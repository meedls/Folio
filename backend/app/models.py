"""Database and persistence. Times are UTC, study days follow the configured zone."""

import os
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    create_engine,
    event,
)
from sqlalchemy import Text as LongText
from sqlalchemy.engine import URL as DatabaseURL
from sqlalchemy.orm import declarative_base, sessionmaker

BASE = Path(__file__).resolve().parents[1]
DEMO = os.getenv("DEMO_MODE", "0") == "1"


def connection_string():
    if url := os.getenv("DATABASE_URL"):
        return url
    if host := os.getenv("FOLIO_DB_HOST"):
        password = os.getenv("POSTGRES_PASSWORD")
        if not DEMO:
            if not password or password == "folio-local":
                raise ValueError("Set POSTGRES_PASSWORD in .env for accounts mode.")
            if len(os.getenv("JWT_SECRET", "")) < 32:
                raise ValueError("Set JWT_SECRET in .env (at least 32 characters).")
        return DatabaseURL.create(
            "postgresql+psycopg",
            username="folio",
            password=password or "folio-local",
            host=host,
            port=5432,
            database="folio",
        ).render_as_string(hide_password=False)
    return f"sqlite:///{BASE / ('demo.db' if DEMO else 'folio.db')}"


URL = connection_string()
engine = create_engine(
    URL,
    pool_pre_ping=True,
    connect_args={"check_same_thread": False} if URL.startswith("sqlite") else {},
)
if URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def sqlite_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")


Session = sessionmaker(bind=engine, expire_on_commit=False)
Base = declarative_base()


def now():
    return datetime.now(UTC).replace(tzinfo=None)


def today():
    return (now() + timedelta(hours=int(os.getenv("UTC_OFFSET", "4")))).date()


def database():
    with Session() as db:
        yield db


def pk():
    return Column(Integer, primary_key=True)


def ref(table, nullable=False):
    return Column(
        Integer,
        ForeignKey(f"{table}.id", ondelete="CASCADE"),
        index=True,
        nullable=nullable,
    )


class Role(Base):
    __tablename__ = "roles"
    id = pk()
    name = Column(String(16), unique=True, nullable=False)


class User(Base):
    __tablename__ = "users"
    id = pk()
    email = Column(String(254), unique=True, nullable=False)
    name = Column(String(80), nullable=False)
    password = Column(String(255), nullable=False)
    role = Column(String(16), ForeignKey("roles.name"), nullable=False)
    active = Column(Boolean, default=True, nullable=False)
    demo = Column(Boolean, default=False, nullable=False)
    version = Column(Integer, default=0, nullable=False)


class Story(Base):
    __tablename__ = "texts"
    id = pk()
    owner = ref("users", True)
    title = Column(String(120), nullable=False)
    level = Column(String(2), nullable=False)
    category = Column(String(40), nullable=False)
    cover = Column(Integer, nullable=False)
    pages = Column(JSON, nullable=False)
    count = Column(Integer, nullable=False)


class Reading(Base):
    __tablename__ = "readings"
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    text_id = Column(
        Integer, ForeignKey("texts.id", ondelete="CASCADE"), primary_key=True
    )
    favorite = Column(Boolean, default=False, nullable=False)
    page = Column(Integer, default=0, nullable=False)
    last_read = Column(DateTime, nullable=True)


class Word(Base):
    __tablename__ = "words"
    id = pk()
    term = Column(String(80), nullable=False, unique=True)


class Card(Base):
    __tablename__ = "user_words"
    __table_args__ = (UniqueConstraint("user_id", "word_id"),)
    id = pk()
    user_id = ref("users")
    word_id = ref("words")
    translation = Column(String(200), nullable=False)
    example = Column(String(500), nullable=False, default="")
    interval = Column(Integer, default=0, nullable=False)
    repetitions = Column(Integer, default=0, nullable=False)
    ease = Column(Float, default=2.5, nullable=False)
    next_review = Column(Date, default=today, nullable=False)
    retry = Column(Boolean, default=False, nullable=False)
    last_review = Column(DateTime, nullable=True)


class Course(Base):
    __tablename__ = "courses"
    id = pk()
    teacher_id = ref("users")
    title = Column(String(120), nullable=False)
    description = Column(LongText, default="", nullable=False)
    level = Column(String(2), nullable=False)
    published = Column(Boolean, default=False, nullable=False)


class Lesson(Base):
    __tablename__ = "lessons"
    id = pk()
    course_id = ref("courses")
    title = Column(String(120), nullable=False)
    content = Column(LongText, default="", nullable=False)


class Task(Base):
    __tablename__ = "tasks"
    id = pk()
    lesson_id = ref("lessons")
    kind = Column(String(16), nullable=False)
    prompt = Column(LongText, nullable=False)
    options = Column(JSON, default=list, nullable=False)
    answer = Column(LongText, default="", nullable=False)


class TaskExplanation(Base):
    __tablename__ = "task_explanations"
    task_id = Column(
        Integer, ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True
    )
    text = Column(LongText, nullable=False)


class Submission(Base):
    __tablename__ = "submissions"
    id = pk()
    user_id = ref("users")
    task_id = ref("tasks")
    answer = Column(LongText, nullable=False)
    shared = Column(Boolean, default=False, nullable=False)
    correct = Column(Boolean, nullable=True)
    created = Column(DateTime, default=now, nullable=False)


class Review(Base):
    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("submission_id", "author_id"),)
    id = pk()
    submission_id = ref("submissions")
    author_id = ref("users")
    comment = Column(LongText, nullable=False)
    teacher = Column(Boolean, nullable=False)


class Activity(Base):
    __tablename__ = "activity"
    id = pk()
    user_id = ref("users")
    day = Column(Date, default=today, index=True, nullable=False)
    kind = Column(String(20), nullable=False)
    quality = Column(Integer)
