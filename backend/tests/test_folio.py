import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import uuid4

import fakeredis
from app import services
from app.learning import clean_subtitles, grade, paginate
from app.models import Card, today
from app.stories import library


def data(c, h):
    r = c.get("/api/dashboard", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_docs_and_demo(client, as_role, monkeypatch):
    assert "/api/texts" in client.get("/openapi.json").json()["paths"]
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/api/dashboard").status_code == 401
    assert len(data(client, as_role())["texts"]) >= 7
    monkeypatch.setattr("app.auth.DEMO", False)
    assert client.post("/api/demo/admin").status_code == 404


def test_accounts_cannot_reuse_demo_database_tokens(client, monkeypatch):
    registration = client.post(
        "/api/register",
        json={
            "name": "Test",
            "email": uuid4().hex + "@school.test",
            "password": "testing123",
        },
    )
    h = {"Authorization": "Bearer " + registration.json()["token"]}
    assert client.get("/api/dashboard", headers=h).is_success
    monkeypatch.setattr("app.auth.DEMO", False)
    assert client.get("/api/dashboard", headers=h).status_code == 401


def test_login_role_revoke(client, as_role):
    account = {"email": uuid4().hex + "@test.local", "password": "testing123"}
    res = client.post(
        "/api/register", json={**account, "name": "Иван", "role": "admin"}
    )
    assert res.status_code == 200
    user = {"Authorization": "Bearer " + res.json()["token"]}
    u = data(client, user)["user"]
    assert u["role"] == "student"
    assert (
        client.post("/api/register", json={**account, "name": "Иван"}).status_code
        == 409
    )
    assert (
        client.post("/api/login", json={**account, "password": "badpass1"}).status_code
        == 400
    )
    url = "/api/users/" + str(u["id"])
    body = {"role": "teacher", "active": True}
    assert client.patch(url, headers=user, json=body).status_code == 403
    assert client.patch(url, headers=as_role("admin"), json=body).status_code == 200
    assert client.get("/api/dashboard", headers=user).status_code == 401
    logged = client.post("/api/login", json=account).json()
    assert (
        data(client, {"Authorization": "Bearer " + logged["token"]})["user"]["role"]
        == "teacher"
    )
    assert client.patch(
        url, headers=as_role("admin"), json={**body, "active": False}
    ).is_success
    assert client.post("/api/login", json=account).status_code == 403


def test_reading(client, as_role):
    auth = as_role()
    raw = "WEBVTT\n\n00:01.100 --> 00:02.455\n<i>Hello</i> world!\n\n00:02.500 --> 00:05.000\nGood morning"
    assert clean_subtitles(raw) == "Hello world!\n\nGood morning"
    assert clean_subtitles("1\r\n00:00:00,000 --> 00:00:03,000\r\nHello!") == "Hello!"
    assert len(paginate("word " * 300)) == 3
    r = client.post(
        "/api/texts",
        headers=auth,
        json={"title": "Subtitles", "level": "A1", "body": raw},
    )
    path = "/api/texts/" + str(r.json()["id"])
    assert client.get(path, headers=auth).json()["pages"] == [clean_subtitles(raw)]
    assert client.get(path, headers=as_role("teacher")).status_code == 404
    assert client.patch(path, headers=auth, json={"page": 2}).status_code == 422
    assert client.patch(
        path, headers=auth, json={"page": 1, "favorite": True}
    ).is_success
    story = data(client, auth)["texts"][-1]
    assert story["page"] == 1 and story["favorite"]
    assert client.delete(path, headers=auth).is_success
    assert client.get(path, headers=auth).status_code == 404


def test_local_dictionary(client, as_role):
    for title, _, _, body in library:
        for term in re.findall("[a-zé]+", (title + " " + body).lower()):
            assert services.lexicon[term], term
    assert (
        client.post(
            "/api/translate", headers=as_role(), json={"term": "Lighthouse"}
        ).json()["translation"]
        == "маяк"
    )


def test_cards(client, as_role):
    student = as_role()
    word = {
        "term": "Window",
        "translation": "окно",
        "example": "Look out of the window.",
    }

    def add():
        return client.post("/api/words", headers=student, json=word).json()["id"]

    key = add()
    assert key == add()
    url = f"/api/words/{key}"
    assert client.delete(url, headers=as_role("teacher")).status_code == 403
    assert (
        client.post(url + "/grade", headers=student, json={"quality": 6}).status_code
        == 422
    )

    def q(n):
        return client.post(url + "/grade", headers=student, json={"quality": n})

    assert q(2).json()["next"] == str(today())
    assert q(4).json()["next"] == str(today() + timedelta(days=1))
    assert q(5).status_code == 409
    assert client.delete(url, headers=student).is_success


def test_sm2():
    card = Card(interval=0, repetitions=0, ease=2.5, retry=False)
    for interval in [1, 6, 15, 38]:
        grade(card, 4)
        assert card.interval == interval
    grade(card, 0)
    assert card.repetitions == 0 and card.retry
    for _ in range(5):
        grade(card, 4)
        grade(card, 0)
    assert card.ease == 1.3
    grade(card, 5)
    grade(card, 3)
    assert card.retry and card.repetitions == 1
    grade(card, 4)
    assert not card.retry and card.interval == 1


def test_course_permissions_and_reviews(client, as_role):
    student = as_role()
    teacher = as_role("teacher")
    reg = client.post(
        "/api/register",
        json={
            "name": "Maya",
            "email": uuid4().hex + "@test.local",
            "password": "password123",
        },
    )
    peer = {"Authorization": "Bearer " + reg.json()["token"]}

    def post(path, h=teacher, code=200, **body):
        r = client.post("/api/" + path, headers=h, json=body)
        assert r.status_code == code, r.text
        return r.json().get("id")

    post("courses", student, 403, title="Example", level="B2")
    cid = post("courses", title="Test", level="A1")
    lid = post(f"courses/{cid}/lessons", title="A lesson")

    def task(kind, **extra):
        return post(f"lessons/{lid}/tasks", kind=kind, prompt="A prompt", **extra)

    a = task(
        "choice", options=["one", "two"], answer="two", explanation="Count the ships."
    )
    b = task("fill", answer="sea")
    c = task("writing")
    post(f"tasks/{c}/submit", student, 403, answer="Test")
    assert client.patch(
        f"/api/courses/{cid}?published=true", headers=teacher
    ).is_success

    def tasks(user=student):
        course = next(x for x in data(client, user)["courses"] if x["id"] == cid)
        return course["lessons"][0]["tasks"]

    assert all("answer" not in t and "explanation" not in t for t in tasks())
    assert tasks(teacher)[0]["explanation"] == "Count the ships."
    post(f"tasks/{a}/submit", student, answer="one", shared=True)
    assert tasks()[0]["explanation"] == "Count the ships."
    assert "answer" not in tasks()[0]
    assert "explanation" not in tasks(peer)[0]
    post(f"tasks/{b}/submit", student, answer=" SEA ")
    private = post(f"tasks/{c}/submit", student, answer="Private")
    shared = post(f"tasks/{c}/submit", student, answer="Shared", shared=True)
    queue = data(client, peer)["queue"]
    assert not any(e["id"] == private for e in queue)
    assert any(e["id"] == shared and not e["student"] for e in queue)
    post(f"submissions/{private}/reviews", peer, 403, comment="not allowed")
    path = f"submissions/{shared}/reviews"
    post(path, student, 403, comment="self")
    post(path, peer, 403, comment="No", correct=True)
    post(path, peer, comment="Nice!")
    post(path, peer, 409, comment="Duplicate")
    post(path, teacher, comment="Accepted", correct=True)
    aa, bb, cc = [t["attempts"][0] for t in tasks()]
    assert aa["correct"] is False and bb["correct"] is True
    assert cc["correct"] and len(cc["reviews"]) == 2


def test_cache_queue(monkeypatch):
    cache = services.cache or fakeredis.FakeRedis()
    monkeypatch.setattr(services, "cache", cache)
    term = "test" + uuid4().hex
    cache.setex("folio:enru:" + term, 10, "проверка")
    assert services.translate(term) == "проверка"

    def consume():
        _, key = cache.blpop("folio:queue", timeout=4)
        assert cache.getdel(key) == b"test audio"
        cache.rpush(key + b":result", "hello")

    with ThreadPoolExecutor(1) as pool:
        future = pool.submit(consume)
        assert services.speech(b"test audio") == "hello"
        future.result()


def test_speech_validation(client, as_role):
    headers = {**as_role(), "Content-Type": "application/octet-stream"}
    assert (
        client.post("/api/speech", headers=headers, content=b"short").status_code == 422
    )
