import re
from collections import Counter
from contextlib import asynccontextmanager
from datetime import timedelta
from typing import Annotated

from fastapi import Body, FastAPI, HTTPException
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from . import auth, courses, services, voice
from .auth import DB, Level, Me, require, save
from .courses import Form, find
from .learning import clean_subtitles, grade, paginate
from .models import BASE, Activity, Card, Reading, Story, User, Word, now, today
from .seed import seed


@asynccontextmanager
async def startup(_):
    seed()
    yield


app = FastAPI(title="Folio · Английский язык", version="1.0", lifespan=startup)
app.include_router(auth.router, prefix="/api")
app.include_router(courses.router, prefix="/api")
app.include_router(voice.router, prefix="/api")


@app.get("/api/health", tags=["Состояние"])
def health(db: DB):
    try:
        db.execute(select(1))
    except SQLAlchemyError as exc:
        raise HTTPException(503, "База данных недоступна.") from exc
    return {"status": "ok"}


class TextForm(Form):
    title: str = Field(min_length=1, max_length=120)
    level: Level
    body: str = Field(min_length=1, max_length=120000)


class Position(Form):
    favorite: bool | None = None
    page: int | None = Field(default=None, ge=0)


class Term(Form):
    term: str = Field(pattern=r"^[a-zA-ZéÉ][a-zA-ZéÉ'’-]{0,79}$")


class WordForm(Term):
    translation: str = Field(min_length=1, max_length=200)
    example: str = Field(max_length=500, default="")


class Dictation(Form):
    guess: str = Field(max_length=100)


def visible(db, user, tid):
    story = find(db, Story, tid)
    require(story.owner in (None, user.id), "Текст не найден", 404)
    return story


@app.get("/api/dashboard", tags=["Обзор"])
def dashboard(user: Me, db: DB):
    uid = user.id
    date = today()
    reading = {
        r.text_id: r for r in db.scalars(select(Reading).where(Reading.user_id == uid))
    }
    texts = []
    for t in db.scalars(
        select(Story)
        .where((Story.owner.is_(None)) | (Story.owner == uid))
        .order_by(Story.id)
    ):
        r = reading.get(t.id)
        texts.append(
            {
                "id": t.id,
                "title": t.title,
                "level": t.level,
                "count": t.count,
                "cover": t.cover,
                "category": t.category,
                "mine": t.owner == uid,
                "total": len(t.pages),
                "page": r.page if r else 0,
                "favorite": r.favorite if r else False,
                "last": r.last_read if r else None,
            }
        )
    cards = [
        {
            "id": c.id,
            "term": term,
            "translation": c.translation,
            "example": c.example,
            "due": c.next_review <= date,
            "next": c.next_review,
            "interval": c.interval,
            "retry": c.retry,
            "repetitions": c.repetitions,
        }
        for c, term in db.execute(
            select(Card, Word.term)
            .join(Word)
            .where(Card.user_id == uid)
            .order_by(Card.last_review.asc().nulls_first(), Card.id.desc())
        )
    ]
    days = Counter()
    reviews = Counter()
    failures = Counter()
    speech_counts = Counter()
    dictations = Counter()
    spelled = Counter()
    for day, kind, q in db.execute(
        select(Activity.day, Activity.kind, Activity.quality).where(
            Activity.user_id == uid
        )
    ):
        days[day] += 1
        if kind == "speech":
            speech_counts[day] += 1
        if kind == "dictation":
            dictations[day] += 1
            spelled[day] += int(q == 1)
        if kind == "review":
            reviews[day] += 1
            if q < 3:
                failures[day] += 1
    streak = 0
    start = date if days[date] else date - timedelta(days=1)
    while days[start - timedelta(days=streak)]:
        streak += 1
    week = []
    for i in reversed(range(7)):
        d = date - timedelta(days=i)
        week.append(
            {
                "day": d,
                "actions": days[d],
                "reviews": reviews[d],
                "errors": failures[d],
                "speech": speech_counts[d],
                "dictations": dictations[d],
                "spelled": spelled[d],
            }
        )

    def account(u):
        return {
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "role": u.role,
            "active": u.active,
            "demo": u.demo,
        }

    users = (
        [account(u) for u in db.scalars(select(User).order_by(User.id.desc()))]
        if user.role == "admin"
        else []
    )
    return dict(
        user=account(user),
        streak=streak,
        week=week,
        texts=texts,
        cards=cards,
        users=users,
        **courses.course_data(db, user),
    )


@app.post("/api/texts", tags=["Чтение"])
def add_text(data: TextForm, user: Me, db: DB):
    body = clean_subtitles(data.body)
    require(
        re.search("[a-zA-Z]", body),
        "Не найден английский текст. Проверьте кодировку и субтитры.",
        422,
    )
    t = Story(
        owner=user.id,
        title=data.title,
        level=data.level,
        count=len(body.split()),
        category="Мой текст",
        cover=-1,
        pages=paginate(body),
    )
    return courses.create(db, t)


@app.get("/api/texts/{tid}", tags=["Чтение"])
def get_text(tid: int, user: Me, db: DB):
    return {"pages": visible(db, user, tid).pages}


@app.patch("/api/texts/{tid}", tags=["Чтение"])
def set_reading(tid: int, data: Position, user: Me, db: DB):
    t = visible(db, user, tid)
    r = db.get(Reading, (user.id, tid))
    if not r:
        r = Reading(user_id=user.id, text_id=tid)
        db.add(r)
    if data.favorite is not None:
        r.favorite = data.favorite
    if data.page is not None:
        require(data.page <= len(t.pages), "Такой страницы нет", 422)
        if data.page != (r.page or 0):
            db.add(Activity(user_id=user.id, kind="read"))
        r.page = data.page
        r.last_read = now()
    save(db)
    return {"ok": True}


@app.delete("/api/texts/{tid}", tags=["Чтение"])
def remove_text(tid: int, user: Me, db: DB):
    t = visible(db, user, tid)
    require(t.owner == user.id)
    db.delete(t)
    save(db)
    return {"ok": True}


@app.post("/api/translate", tags=["Словарь"])
def lookup(data: Term, user: Me):
    return {"translation": services.translate(data.term.lower())}


@app.post("/api/words", tags=["Словарь"])
def store_word(data: WordForm, user: Me, db: DB):
    term = data.term.lower()
    word = db.scalar(select(Word).where(Word.term == term))
    if not word:
        word = Word(term=term)
        db.add(word)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            word = db.scalar(select(Word).where(Word.term == term))
    card = db.scalar(
        select(Card).where(Card.user_id == user.id, Card.word_id == word.id)
    )
    if not card:
        card = Card(user_id=user.id, word_id=word.id)
        db.add_all([card, Activity(user_id=user.id, kind="word")])
    card.translation = data.translation
    card.example = data.example
    save(db)
    return {"id": card.id}


@app.delete("/api/words/{wid}", tags=["Словарь"])
def remove_word(wid: int, user: Me, db: DB):
    card = find(db, Card, wid)
    require(card.user_id == user.id)
    db.delete(card)
    save(db)
    return {"ok": True}


@app.post("/api/words/{wid}/grade", tags=["Карточки"])
def grade_word(
    wid: int, quality: Annotated[int, Body(embed=True, ge=0, le=5)], user: Me, db: DB
):
    card = db.scalar(
        select(Card).where(Card.id == wid, Card.user_id == user.id).with_for_update()
    )
    require(card, "Карточка не найдена", 404)
    require(card.next_review <= today(), "Карточка уже повторена", 409)
    grade(card, quality)
    db.add(Activity(user_id=user.id, kind="review", quality=quality))
    save(db)
    return {"next": card.next_review}


@app.post("/api/words/{wid}/dictation", tags=["Карточки"])
def check_spelling(wid: int, data: Dictation, user: Me, db: DB):
    term = db.scalar(
        select(Word.term).join(Card).where(Card.id == wid, Card.user_id == user.id)
    )
    require(term, "Карточка не найдена", 404)
    correct = term.casefold().replace("’", "'") == data.guess.casefold().replace(
        "’", "'"
    )
    db.add(Activity(user_id=user.id, kind="dictation", quality=int(correct)))
    save(db)
    return {"correct": correct}


@app.post("/api/speech", tags=["Произношение"])
def speech(
    user: Me,
    db: DB,
    pcm: Annotated[
        bytes,
        Body(
            media_type="application/octet-stream",
            description="PCM 16-bit mono 16 kHz, до 15 секунд",
        ),
    ],
):
    if not (3200 <= len(pcm) <= 480000) or len(pcm) % 2:
        raise HTTPException(422, "Запись должна длиться от 0,1 до 15 секунд.")
    result = services.speech(pcm)
    if result:
        db.add(Activity(user_id=user.id, kind="speech"))
        save(db)
    return {"text": result}


public = BASE.parent / "frontend" / "dist"
if public.is_dir():
    app.mount("/", StaticFiles(directory=public, html=True), name="web")
else:

    @app.get("/", include_in_schema=False)
    def root():
        return RedirectResponse("/docs")
