import json
import re
from pathlib import Path
from unittest.mock import Mock
from zipfile import ZipFile

from app import services, voice
from app.stories import library

SRC = Path(__file__).resolve().parents[2] / "frontend" / "src"


def test_voice_access_and_validation(client, as_role):
    assert client.post("/api/voice", json={"text": "walk"}).status_code == 401
    headers = as_role()
    for data in (
        {"text": "walk", "voice": "unknown"},
        {"text": "   "},
        {"text": "привет"},
        {"text": "a" * 241},
        {"text": "a" + "1" * 25},
    ):
        assert client.post("/api/voice", headers=headers, json=data).status_code == 422
    r = client.post(
        "/api/voice",
        headers=headers,
        json={"text": "I can see the river from my window."},
    )
    assert r.status_code == 200
    assert r.headers["content-type"] == "audio/mpeg" and len(r.content) > 10000
    assert r.headers["cache-control"] == "private, no-store"
    assert voice.normalize("  It’s   sunny!  ") == "It's sunny!"


def test_builtin_tracks_and_translations():
    def read(name):
        return json.loads((SRC / name).read_text(encoding="utf-8-sig"))

    parallel = read("parallel.json")
    with ZipFile(voice.SAMPLES) as samples:
        assert samples.testzip() is None

        def available(line, speaker="heart", slow=False):
            key = voice.sample_key(voice.normalize(line), speaker, slow)
            assert samples.getinfo(key).file_size > 1000

        for index, (_, _, _, body) in enumerate(library):
            assert len(parallel[index]) == len(body.split("\n\n"))
            assert all(p.strip() for p in parallel[index])
            for line in re.split(r"(?<=[.!?])\s+|(?<=[.!?]”)\s+|\n\n", body):
                assert len(line) <= 220
                available(line)
        for group in read("phrases.json"):
            for item in group["items"]:
                available(item["focus"])
                for speaker in voice.SPEAKERS:
                    for slow in (False, True):
                        available(item["text"], speaker, slow)


def test_voice_cache_and_missing_model(client, as_role, monkeypatch):
    headers = as_role()
    audio = Mock(return_value=b"RIFF-generated")
    monkeypatch.setattr(voice, "render", audio)
    voice._cached.cache_clear()
    try:
        for speaker, slow in (
            ("emma", True),
            ("emma", True),
            ("emma", False),
            ("michael", False),
        ):
            response = client.post(
                "/api/voice",
                headers=headers,
                json={"text": "An unfamiliar example", "voice": speaker, "slow": slow},
            )
            assert response.headers["content-type"] == "audio/wav"
            assert response.content == b"RIFF-generated"
            audio.assert_called_with("An unfamiliar example.", speaker, slow)
        assert audio.call_count == 3
        audio.side_effect = FileNotFoundError()
        assert (
            client.post(
                "/api/voice", headers=headers, json={"text": "A different example."}
            ).status_code
            == 503
        )
        assert (
            client.post(
                "/api/voice", headers=headers, json={"text": "river"}
            ).status_code
            == 200
        )
    finally:
        voice._cached.cache_clear()


def test_dictation_and_practice_progress(client, as_role, monkeypatch):
    student = as_role()

    def state():
        item = client.get("/api/dashboard", headers=student).json()
        return item["week"][-1], item["cards"]

    before, cards = state()
    path = f"/api/words/{cards[0]['id']}/dictation"
    assert (
        client.post(
            path, headers=as_role("teacher"), json={"guess": "hello"}
        ).status_code
        == 404
    )
    for value, correct in (
        ("", False),
        ("incorrect", False),
        (" " + cards[0]["term"].upper() + " ", True),
    ):
        assert client.post(path, headers=student, json={"guess": value}).json() == {
            "correct": correct
        }
    monkeypatch.setattr(services, "speech", lambda pcm: "the river")
    r = client.post(
        "/api/speech",
        headers={**student, "Content-Type": "application/octet-stream"},
        content=bytes(8000),
    )
    assert r.json() == {"text": "the river"}
    after, unchanged = state()
    assert after["dictations"] == before["dictations"] + 3
    assert after["spelled"] == before["spelled"] + 1
    assert after["speech"] == before["speech"] + 1
    assert after["reviews"] == before["reviews"]
    assert cards == unchanged
