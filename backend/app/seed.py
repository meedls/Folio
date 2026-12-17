import os
from datetime import timedelta

from sqlalchemy import inspect, select

from .auth import Credentials, hasher
from .models import (
    DEMO,
    Activity,
    Base,
    Card,
    Course,
    Lesson,
    Reading,
    Role,
    Session,
    Story,
    Submission,
    Task,
    TaskExplanation,
    User,
    Word,
    engine,
    now,
    today,
)
from .services import lexicon
from .stories import stories


def seed():
    add_notes = DEMO and not inspect(engine).has_table(TaskExplanation.__tablename__)
    Base.metadata.create_all(engine)
    with Session() as db:
        if not db.scalar(select(Role)):
            db.add_all(Role(name=r) for r in ("student", "teacher", "admin"))
            db.flush()
        if not db.scalar(select(Story).where(Story.owner.is_(None))):
            db.add_all(stories())
            db.flush()
        has_demo = bool(db.scalar(select(User.id).where(User.demo.is_(True)).limit(1)))
        in_compose = os.getenv("FOLIO_DB_HOST") and not os.getenv("DATABASE_URL")
        if in_compose:
            has_accounts = bool(db.scalar(select(User.id).limit(1)))
            if has_accounts and has_demo != DEMO:
                raise ValueError("Use separate Compose projects for demo and accounts.")
        email = os.getenv("ADMIN_EMAIL", "").strip().lower()
        password = os.getenv("ADMIN_PASSWORD", "")
        if (
            in_compose
            and not DEMO
            and not db.scalar(
                select(User.id)
                .where(User.role == "admin", User.active.is_(True))
                .limit(1)
            )
            and not (email and password)
        ):
            raise ValueError("Set ADMIN_EMAIL and ADMIN_PASSWORD for the first login.")
        if email or password:
            try:
                Credentials(email=email, password=password)
                if email.endswith("@folio.demo"):
                    raise ValueError()
            except ValueError:
                raise ValueError(
                    "Check ADMIN_EMAIL and ADMIN_PASSWORD (8–128 characters)."
                ) from None
        if (
            email
            and password
            and not db.scalar(select(User).where(User.email == email))
        ):
            db.add(
                User(
                    email=email,
                    name="Администратор",
                    password=hasher.hash(password),
                    role="admin",
                )
            )
        if DEMO and not has_demo:
            demo(db)
            add_notes = True
        if add_notes:
            add_demo_explanations(db)
        db.commit()


def add_demo_explanations(db):
    """Include existing demo installations without resetting lessons or submissions."""
    examples = {
        "Как попросить билет туда и обратно?": "Return означает возвращение. В британской кассе return ticket включает обратную поездку, single ticket — только поездку в одну сторону. Window seat — место у окна.",
        "Вставьте слово «вокзал» в предложение «See you at the train ___.»": "Сочетание train station означает «вокзал». Для автобусной остановки обычно говорят bus stop. Целиком фраза звучит так — See you at the train station.",
        "I have a ___ under the name Brown. Вставьте слово «бронирование».": "A reservation — бронь. В гостинице можно сказать I have a reservation under the name Brown — «У меня бронь на имя Браун».",
        "What guides the ships?": "В тексте сказано The beam of a lighthouse guides ships. Beam здесь означает луч света. В вариантах ответа эту мысль передаёт слово light.",
        "Как будет «маяк» по-английски?": "В слове lighthouse соединены light («свет») и house («дом»). Они пишутся слитно. Ударение падает на первый слог.",
    }
    query = (
        select(Task)
        .join(Lesson)
        .join(Course)
        .join(User)
        .where(
            User.demo.is_(True),
            User.email == "teacher@folio.demo",
            Course.title.in_(["Английский в путешествии", "Рассказы о море"]),
            Task.prompt.in_(examples),
            Task.id.not_in(select(TaskExplanation.task_id)),
        )
    )
    for task in db.scalars(query):
        db.add(TaskExplanation(task_id=task.id, text=examples[task.prompt]))


def demo(db):
    student, teacher, admin, peer = [
        User(
            name=n,
            email=k + "@folio.demo",
            role="student" if k == "peer" else k,
            demo=True,
            password="!",
        )
        for k, n in [
            ("student", "Анна Крылова"),
            ("teacher", "Илья Соколов"),
            ("admin", "Мария Орлова"),
            ("peer", "Саша Волков"),
        ]
    ]
    db.add_all([student, teacher, admin, peer])
    db.flush()
    books = list(
        db.scalars(select(Story).where(Story.owner.is_(None)).order_by(Story.id))
    )
    db.add(Reading(user_id=student.id, text_id=books[0].id, page=2, last_read=now()))
    db.add(Reading(user_id=student.id, text_id=books[2].id, favorite=True))
    for term in [
        "habit",
        "harbour",
        "narrow",
        "lighthouse",
        "sunset",
        "shore",
        "beam",
        "stairs",
    ]:
        word = db.scalar(select(Word).where(Word.term == term))
        if not word:
            word = Word(term=term)
            db.add(word)
            db.flush()
        example = next(
            (
                s.strip() + "."
                for p in books[0].pages
                for s in p.split(".")
                if term in s.lower()
            ),
            "",
        )
        db.add(
            Card(
                user_id=student.id,
                word_id=word.id,
                translation=lexicon[term],
                example=example,
            )
        )
    for i, n in enumerate([8, 3, 7, 5, 4]):
        for j in range(n):
            db.add(
                Activity(
                    user_id=student.id,
                    day=today() - timedelta(days=i),
                    kind="word" if i == 0 else "review",
                    quality=None if i == 0 else (j % 4) + 2,
                )
            )
    for title, level, description, lessons in [
        (
            "Английский в путешествии",
            "A2",
            "Билеты, гостиница и прогулки по городу.",
            [
                (
                    "На вокзале",
                    "A single ticket — билет в одну сторону. A return ticket — билет туда и обратно. Чтобы вежливо попросить билет, начните с «Could I have …?»",
                    [
                        (
                            "choice",
                            "Как попросить билет туда и обратно?",
                            [
                                "A single ticket, please.",
                                "A return ticket, please.",
                                "A window seat, please.",
                            ],
                            "A return ticket, please.",
                        ),
                        (
                            "fill",
                            "Вставьте слово «вокзал» в предложение «See you at the train ___.»",
                            [],
                            "station",
                        ),
                        (
                            "writing",
                            "Вы в Лондоне. Попросите билет до Оксфорда и уточните время отправления.",
                            [],
                            "",
                        ),
                    ],
                ),
                (
                    "В гостинице",
                    "A reservation — бронирование. Check in — заселиться. Check out — выехать.",
                    [
                        (
                            "fill",
                            "I have a ___ under the name Brown. Вставьте слово «бронирование».",
                            [],
                            "reservation",
                        ),
                        (
                            "writing",
                            "Попросите номер на две ночи и узнайте, включён ли завтрак.",
                            [],
                            "",
                        ),
                    ],
                ),
            ],
        ),
        (
            "Рассказы о море",
            "B1",
            "Практика чтения и лексика из The Lighthouse Keeper.",
            [
                (
                    "Жизнь на берегу",
                    "The beam of a lighthouse guides ships to the harbour. Обратите внимание на слова beam, lighthouse и harbour.",
                    [
                        (
                            "choice",
                            "What guides the ships?",
                            ["The wind", "A light", "A blanket"],
                            "A light",
                        ),
                        ("fill", "Как будет «маяк» по-английски?", [], "lighthouse"),
                        (
                            "writing",
                            "Опишите побережье в трёх предложениях на английском.",
                            [],
                            "",
                        ),
                    ],
                )
            ],
        ),
    ]:
        course = Course(
            title=title,
            teacher_id=teacher.id,
            description=description,
            level=level,
            published=True,
        )
        db.add(course)
        db.flush()
        for name, content, tasks in lessons:
            lesson = Lesson(course_id=course.id, title=name, content=content)
            db.add(lesson)
            db.flush()
            for kind, prompt, options, answer in tasks:
                task = Task(
                    lesson_id=lesson.id,
                    kind=kind,
                    prompt=prompt,
                    options=options,
                    answer=answer,
                )
                db.add(task)
                db.flush()
                if name == "На вокзале":
                    if kind == "writing":
                        db.add(
                            Submission(
                                user_id=peer.id,
                                task_id=task.id,
                                answer="Could I have a ticket to Oxford, please? What time the train leaves?",
                                shared=True,
                            )
                        )
                    else:
                        db.add(
                            Submission(
                                user_id=peer.id,
                                task_id=task.id,
                                answer=answer if kind == "choice" else "stop",
                                correct=kind == "choice",
                            )
                        )
