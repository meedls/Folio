import os
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .models import DEMO, User, database

router = APIRouter(tags=["Доступ"])
secret = os.getenv("JWT_SECRET") or secrets.token_hex(32)
hasher = PasswordHash.recommended()
bearer = HTTPBearer(auto_error=False)
DB = Annotated[Session, Depends(database)]
RoleName = Literal["student", "teacher", "admin"]
Level = Literal["A1", "A2", "B1", "B2", "C1", "C2"]


def save(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Эта запись уже существует. Обновите страницу.")


def require(ok, msg="Недостаточно прав", status=403):
    if not ok:
        raise HTTPException(status, msg)


def issue(user):
    require(user.active, "Учётная запись отключена")
    token = jwt.encode(
        {
            "sub": str(user.id),
            "v": user.version,
            "demo_mode": DEMO,
            "exp": datetime.now(UTC) + timedelta(days=7),
        },
        secret,
        algorithm="HS256",
    )
    return {"token": token}


def current(
    db: DB, auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
):
    try:
        payload = jwt.decode(
            auth.credentials if auth else "",
            secret,
            algorithms=["HS256"],
            options={"require": ["exp", "sub"]},
        )
        user = db.get(User, int(payload["sub"]))
        if (
            user
            and user.active
            and user.version == payload.get("v")
            and payload.get("demo_mode") is DEMO
            and (DEMO or not user.demo)
        ):
            return user
    except (jwt.PyJWTError, ValueError, TypeError, OverflowError):
        pass
    raise HTTPException(401, "Войдите в аккаунт заново.")


Me = Annotated[User, Depends(current)]


class Credentials(BaseModel):
    email: str = Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    password: str = Field(min_length=8, max_length=128)


class Signup(Credentials):
    name: str = Field(min_length=1, max_length=80)


@router.get("/config")
def config():
    return {"demo": DEMO, "translation": os.getenv("ALLOW_TRANSLATION", "1") != "0"}


@router.post("/register")
def register(data: Signup, db: DB):
    require(data.name.strip(), "Укажите имя", 422)
    email = data.email.lower()
    require(not email.endswith("@folio.demo"), "Служебный домен", 422)
    require(
        not db.scalar(select(User).where(User.email == email)),
        "Такая почта уже зарегистрирована",
        409,
    )
    user = User(
        name=data.name.strip(),
        email=email,
        password=hasher.hash(data.password),
        role="student",
    )
    db.add(user)
    save(db)
    return issue(user)


@router.post("/login")
def login(data: Credentials, db: DB):
    user = db.scalar(
        select(User).where(User.email == data.email.lower(), User.demo.is_(False))
    )
    require(
        user and hasher.verify(data.password, user.password),
        "Проверьте почту и пароль",
        400,
    )
    return issue(user)


@router.post("/demo/{role}")
def demo(role: RoleName, db: DB):
    require(DEMO, "Деморежим отключён", 404)
    return issue(
        db.scalar(
            select(User).where(User.email == role + "@folio.demo", User.demo.is_(True))
        )
    )


class Account(BaseModel):
    role: RoleName
    active: bool


@router.patch("/users/{uid}")
def update_user(uid: int, data: Account, user: Me, db: DB):
    require(user.role == "admin")
    target = db.get(User, uid)
    require(
        target and not target.demo and user.id != uid, "Нельзя изменить этот аккаунт"
    )
    target.role = data.role
    target.active = data.active
    target.version += 1
    save(db)
    return {"ok": True}
