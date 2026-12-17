from collections import defaultdict
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from .auth import DB, Level, Me, require, save
from .models import (
    Activity,
    Course,
    Lesson,
    Review,
    Submission,
    Task,
    TaskExplanation,
    User,
)

router = APIRouter(tags=["Курсы и проверка"])


class Form(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class CourseForm(Form):
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(max_length=1000, default="")
    level: Level


class LessonForm(Form):
    title: str = Field(min_length=1, max_length=120)
    content: str = Field(max_length=20000, default="")


class TaskForm(Form):
    kind: Literal["choice", "fill", "writing"]
    prompt: str = Field(min_length=1, max_length=2000)
    options: list[str] = Field(default_factory=list, max_length=8)
    answer: str = Field(default="", max_length=500)
    explanation: str = Field(default="", max_length=1000)


class Response(Form):
    answer: str = Field(min_length=1, max_length=4000)
    shared: bool = False


class Feedback(Form):
    comment: str = Field(min_length=1, max_length=2000)
    correct: bool | None = None


def find(db, cls, key):
    obj = db.get(cls, key)
    require(obj, "Запись не найдена", 404)
    return obj


def manages(user, course):
    return user.role == "admin" or (
        user.role == "teacher" and user.id == course.teacher_id
    )


def locked_course(db, cid):
    # Submitting a solution and removing its parent must agree on one course state.
    course = db.scalar(select(Course).where(Course.id == cid).with_for_update())
    require(course, "Курс не найден", 404)
    return course


def managed_course(db, user, cid):
    course = locked_course(db, cid)
    require(manages(user, course))
    return course


def change_fields(db, obj, data):
    for key, value in data.model_dump().items():
        setattr(obj, key, value)
    save(db)
    return {"id": obj.id}


def remove_unused(db, obj, condition):
    submitted = db.scalar(
        select(Submission.id).join(Task).join(Lesson).where(condition).limit(1)
    )
    require(
        submitted is None,
        "Есть ответы учеников. Чтобы сохранить их, снимите курс с публикации.",
        409,
    )
    db.delete(obj)
    save(db)
    return {"ok": True}


def create(db, obj):
    db.add(obj)
    save(db)
    return {"id": obj.id}


@router.post("/courses")
def new_course(data: CourseForm, user: Me, db: DB):
    require(user.role in ("teacher", "admin"))
    return create(db, Course(teacher_id=user.id, **data.model_dump()))


@router.put("/courses/{cid}")
def edit_course(cid: int, data: CourseForm, user: Me, db: DB):
    return change_fields(db, managed_course(db, user, cid), data)


@router.delete("/courses/{cid}")
def delete_course(cid: int, user: Me, db: DB):
    return remove_unused(db, managed_course(db, user, cid), Lesson.course_id == cid)


@router.patch("/courses/{cid}")
def publish(cid: int, published: bool, user: Me, db: DB):
    course = managed_course(db, user, cid)
    if published:
        require(
            db.scalar(select(Lesson.id).where(Lesson.course_id == cid)),
            "Сначала добавьте урок",
            422,
        )
    course.published = published
    save(db)
    return {"ok": True}


@router.post("/courses/{cid}/lessons")
def new_lesson(cid: int, data: LessonForm, user: Me, db: DB):
    managed_course(db, user, cid)
    return create(db, Lesson(course_id=cid, **data.model_dump()))


@router.put("/lessons/{lid}")
def edit_lesson(lid: int, data: LessonForm, user: Me, db: DB):
    lesson = find(db, Lesson, lid)
    managed_course(db, user, lesson.course_id)
    return change_fields(db, lesson, data)


@router.delete("/lessons/{lid}")
def delete_lesson(lid: int, user: Me, db: DB):
    lesson = find(db, Lesson, lid)
    course = managed_course(db, user, lesson.course_id)
    other = db.scalar(
        select(Lesson.id)
        .where(Lesson.course_id == course.id, Lesson.id != lid)
        .limit(1)
    )
    if other is None:
        course.published = False
    return remove_unused(db, lesson, Lesson.id == lid)


def task_fields(data):
    if data.kind == "choice":
        require(
            2 <= len(set(data.options)) == len(data.options)
            and all(0 < len(o) <= 500 for o in data.options)
            and data.answer in data.options,
            "Укажите разные варианты и верный ответ",
            422,
        )
    else:
        data.options = []
        if data.kind == "fill":
            require(data.answer, "Введите правильный ответ", 422)
        else:
            data.answer = ""
    return data.model_dump(exclude={"explanation"})


def set_explanation(db, task, explanation):
    note = db.get(TaskExplanation, task.id)
    if explanation and task.kind != "writing":
        if note:
            note.text = explanation
        else:
            db.add(TaskExplanation(task_id=task.id, text=explanation))
    elif note:
        db.delete(note)
    save(db)
    return {"id": task.id}


@router.post("/lessons/{lid}/tasks")
def new_task(lid: int, data: TaskForm, user: Me, db: DB):
    lesson = find(db, Lesson, lid)
    managed_course(db, user, lesson.course_id)
    task = Task(lesson_id=lid, **task_fields(data))
    db.add(task)
    db.flush()
    return set_explanation(db, task, data.explanation)


def course_for(db, task):
    return db.get(Course, db.get(Lesson, task.lesson_id).course_id)


def task_and_course(db, tid):
    cid = db.scalar(select(Lesson.course_id).join(Task).where(Task.id == tid))
    require(cid, "Задание не найдено", 404)
    course = locked_course(db, cid)
    return find(db, Task, tid), course


@router.put("/tasks/{tid}")
def edit_task(tid: int, data: TaskForm, user: Me, db: DB):
    task, course = task_and_course(db, tid)
    require(manages(user, course))
    fields = task_fields(data)
    if any(getattr(task, key) != value for key, value in fields.items()):
        submitted = db.scalar(
            select(Submission.id).where(Submission.task_id == tid).limit(1)
        )
        require(
            submitted is None,
            "У задания уже есть ответы. Можно изменить только пояснение.",
            409,
        )
        for key, value in fields.items():
            setattr(task, key, value)
    return set_explanation(db, task, data.explanation)


@router.delete("/tasks/{tid}")
def delete_task(tid: int, user: Me, db: DB):
    task, course = task_and_course(db, tid)
    require(manages(user, course))
    return remove_unused(db, task, Task.id == tid)


@router.post("/tasks/{tid}/submit")
def submit(tid: int, data: Response, user: Me, db: DB):
    task, course = task_and_course(db, tid)
    require(user.role == "student" and course.published)
    if task.kind == "choice":
        require(data.answer in task.options, "Выберите вариант", 422)
    written = task.kind == "writing"
    correct = None if written else data.answer.casefold() == task.answer.casefold()
    item = Submission(
        user_id=user.id,
        task_id=tid,
        answer=data.answer,
        shared=written and data.shared,
        correct=correct,
    )
    db.add(Activity(user_id=user.id, kind="task"))
    return create(db, item)


@router.post("/submissions/{sid}/reviews")
def review(sid: int, data: Feedback, user: Me, db: DB):
    sub = db.scalar(select(Submission).where(Submission.id == sid).with_for_update())
    require(sub and user.id != sub.user_id)
    task = find(db, Task, sub.task_id)
    course = course_for(db, task)
    teacher = manages(user, course)
    require(
        task.kind == "writing"
        and (teacher or (user.role == "student" and sub.shared and course.published))
    )
    if teacher:
        require(data.correct is not None, "Укажите результат", 422)
        require(sub.correct is None, "Работа уже оценена", 409)
        sub.correct = data.correct
    else:
        require(data.correct is None, "Оценку ставит преподаватель")
    db.add(Activity(user_id=user.id, kind="feedback"))
    return create(
        db,
        Review(
            submission_id=sid, author_id=user.id, teacher=teacher, comment=data.comment
        ),
    )


def course_data(db, user):
    """Only course owners see answer keys. Peers see opted-in free responses."""
    student = user.role == "student"
    query = select(Course).order_by(Course.id.desc())
    if student:
        query = query.where(Course.published.is_(True))
    elif user.role == "teacher":
        query = query.where(Course.teacher_id == user.id)
    courses = {
        c.id: {
            "id": c.id,
            "title": c.title,
            "level": c.level,
            "description": c.description,
            "published": c.published,
            "lessons": [],
        }
        for c in db.scalars(query)
    }
    lessons = {}
    tasks = {}
    for l in db.scalars(
        select(Lesson).where(Lesson.course_id.in_(courses.keys())).order_by(Lesson.id)
    ):
        lessons[l.id] = {
            "id": l.id,
            "title": l.title,
            "content": l.content,
            "tasks": [],
        }
        courses[l.course_id]["lessons"].append(lessons[l.id])
    explanations = {}
    for t, note in db.execute(
        select(Task, TaskExplanation.text)
        .outerjoin(TaskExplanation)
        .where(Task.lesson_id.in_(lessons.keys()))
        .order_by(Task.id)
    ):
        info = {
            "id": t.id,
            "kind": t.kind,
            "prompt": t.prompt,
            "options": t.options,
            "attempts": [],
            "lesson": lessons[t.lesson_id]["title"],
        }
        if not student:
            info["answer"] = t.answer
        if note:
            explanations[t.id] = note
        lessons[t.lesson_id]["tasks"].append(info)
        tasks[t.id] = info
    check = []
    submissions = (
        select(Submission, User.name)
        .join(User, User.id == Submission.user_id)
        .where(Submission.task_id.in_(tasks.keys()))
        .order_by(Submission.id.desc())
    )
    if student:
        submissions = submissions.where(
            (Submission.user_id == user.id) | Submission.shared.is_(True)
        )
    rows = db.execute(submissions).all()
    notes = defaultdict(list)
    for r in db.scalars(
        select(Review)
        .where(Review.submission_id.in_([s.id for s, _ in rows]))
        .order_by(Review.id)
    ):
        notes[r.submission_id].append(
            {"comment": r.comment, "teacher": r.teacher, "mine": r.author_id == user.id}
        )
    for s, name in rows:
        t = tasks[s.task_id]
        own = s.user_id == user.id
        entry = {
            "id": s.id,
            "answer": s.answer,
            "correct": s.correct,
            "shared": s.shared,
            "created": s.created,
            "student": name if not student else "",
            "reviews": notes[s.id],
        }
        if own or not student:
            t["attempts"].append(entry)
        if not own and t["kind"] == "writing":
            if student:
                entry["reviews"] = [r for r in notes[s.id] if r["mine"]]
                entry["correct"] = None
            check.append(dict(**entry, prompt=t["prompt"], lesson=t["lesson"]))
    for tid, note in explanations.items():
        # A peer's work never unlocks the note for a student.
        if not student or tasks[tid]["attempts"]:
            tasks[tid]["explanation"] = note
    return {"courses": list(courses.values()), "queue": check}
