"""Exercise the course editor through the same endpoints used by the browser."""

from uuid import uuid4

import pytest

COURSE = {"title": "First steps", "description": "Beginners", "level": "A1"}
LESSON = {"title": "Greetings", "content": "Hello!"}
TASK = {
    "kind": "choice",
    "prompt": "Добрый день",
    "options": ["Hello", "Bye"],
    "answer": "Hello",
    "explanation": "Hello is a greeting.",
}


@pytest.fixture
def lesson_tree(client, as_role):
    teacher = as_role("teacher")

    def add(url, body):
        response = client.post(url, headers=teacher, json=body)
        assert response.is_success, response.text
        return response.json()["id"]

    course = add("/api/courses", COURSE)
    lesson = add(f"/api/courses/{course}/lessons", LESSON)
    task = add(f"/api/lessons/{lesson}/tasks", TASK)
    return (f"/api/courses/{course}", f"/api/lessons/{lesson}", f"/api/tasks/{task}")


def editor_view(client, user, path):
    courses = client.get("/api/dashboard", headers=user).json()["courses"]
    return next((c for c in courses if path == f"/api/courses/{c['id']}"), None)


def test_course_edit_and_delete(client, as_role, lesson_tree):
    course, lesson, task = lesson_tree
    teacher = as_role("teacher")
    assert client.put(
        course, headers=teacher, json={**COURSE, "level": "B1"}
    ).is_success
    assert client.put(
        lesson, headers=teacher, json={**LESSON, "title": "Updated"}
    ).is_success
    assert (
        client.put(
            task, headers=teacher, json={**TASK, "options": ["Hello", "Hello"]}
        ).status_code
        == 422
    )
    fill = {"kind": "fill", "prompt": "Good __", "answer": "morning"}
    assert client.put(task, headers=teacher, json=fill).is_success
    info = editor_view(client, teacher, course)
    assert info["level"] == "B1"
    assert info["lessons"][0]["title"] == "Updated"
    saved = info["lessons"][0]["tasks"][0]
    assert (
        saved["options"] == []
        and "explanation" not in saved
        and saved["answer"] == "morning"
    )
    assert client.patch(course + "?published=true", headers=teacher).is_success
    assert client.delete(task, headers=teacher).is_success
    assert client.delete(lesson, headers=teacher).is_success
    assert not editor_view(client, teacher, course)["published"]
    assert client.delete(course, headers=teacher).is_success
    assert editor_view(client, teacher, course) is None


def test_other_teacher_cannot_manage(client, as_role, lesson_tree):
    account = {"email": uuid4().hex + "@school.test", "password": "testing123"}
    res = client.post("/api/register", json=dict(account, name="Teacher"))
    student = {"Authorization": "Bearer " + res.json()["token"]}
    uid = client.get("/api/dashboard", headers=student).json()["user"]["id"]
    assert client.patch(
        f"/api/users/{uid}",
        headers=as_role("admin"),
        json={"role": "teacher", "active": True},
    ).is_success
    other = {
        "Authorization": "Bearer "
        + client.post("/api/login", json=account).json()["token"]
    }
    for headers in [as_role(), other]:
        for path, fields in zip(lesson_tree, (COURSE, LESSON, TASK), strict=True):
            assert client.delete(path, headers=headers).status_code == 403
            assert client.put(path, headers=headers, json=fields).status_code == 403
        assert (
            client.patch(
                lesson_tree[0] + "?published=true", headers=headers
            ).status_code
            == 403
        )


def test_preserve_submissions(client, as_role, lesson_tree):
    course, _, task = lesson_tree
    student, teacher = as_role(), as_role("teacher")
    assert client.patch(course + "?published=true", headers=teacher).is_success
    assert client.post(
        task + "/submit", headers=student, json={"answer": "Bye"}
    ).is_success
    for url in lesson_tree:
        assert client.delete(url, headers=teacher).status_code == 409
    assert (
        client.put(task, headers=teacher, json={**TASK, "answer": "Bye"}).status_code
        == 409
    )
    assert client.put(
        task, headers=teacher, json={**TASK, "explanation": "Review greetings."}
    ).is_success
    saved = editor_view(client, student, course)["lessons"][0]["tasks"][0]
    assert saved["explanation"] == "Review greetings." and "answer" not in saved
    assert saved["attempts"][0]["correct"] is False
    assert client.patch(course + "?published=false", headers=teacher).is_success
    assert editor_view(client, student, course) is None
    assert client.delete(course, headers=teacher).status_code == 409
