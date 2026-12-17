import html
import json
import os
import secrets
from contextlib import suppress
from functools import lru_cache
from pathlib import Path

import httpx
import redis
from fastapi import HTTPException

from .models import BASE

lexicon = json.loads(
    Path(__file__).with_name("en-ru.json").read_text(encoding="utf-8-sig")
)
cache_url = os.getenv("REDIS_URL")
cache = (
    redis.Redis.from_url(cache_url, socket_connect_timeout=1, socket_timeout=25)
    if cache_url
    else None
)
model_dir = BASE / "model" / "vosk-model-small-en-us-0.15"


def translate(term):
    if term in lexicon:
        return lexicon[term]
    key = "folio:enru:" + term
    if cache:
        with suppress(redis.RedisError):
            hit = cache.get(key)
            if hit:
                return hit.decode()
    if os.getenv("ALLOW_TRANSLATION", "1") == "0":
        return ""
    try:
        r = httpx.get(
            "https://api.mymemory.translated.net/get",
            params={"q": term, "langpair": "en|ru"},
            timeout=5,
        )
        r.raise_for_status()
        data = r.json()
        if str(data.get("responseStatus")) != "200":
            return ""
        value = html.unescape(data["responseData"]["translatedText"]).strip()[:200]
        if value.casefold() == term.casefold():
            return ""
        if cache:
            with suppress(redis.RedisError):
                cache.setex(key, 604800, value)
        return value
    except (httpx.HTTPError, ValueError, TypeError, KeyError):
        return ""


@lru_cache(maxsize=1)
def model():
    import vosk

    vosk.SetLogLevel(-1)
    return vosk.Model(str(model_dir))


def recognise(pcm):
    import vosk

    reader = vosk.KaldiRecognizer(model(), 16000)
    parts = []
    for i in range(0, len(pcm), 8000):
        if reader.AcceptWaveform(pcm[i : i + 8000]):
            parts.append(json.loads(reader.Result())["text"])
    parts.append(json.loads(reader.FinalResult())["text"])
    return " ".join(filter(None, parts))


def speech(pcm):
    if not cache:
        if not model_dir.is_dir():
            raise HTTPException(
                503,
                "Модель Vosk не установлена. Запустите python download_model.py в папке backend.",
            )
        return recognise(pcm)
    key = "folio:audio:" + secrets.token_hex(16)
    try:
        cache.setex(key, 30, pcm)
        cache.rpush("folio:queue", key)
        result = cache.blpop(key + ":result", timeout=20)
        if result and result[1] != b"!":
            return result[1].decode()
    except redis.RedisError:
        pass
    raise HTTPException(
        503, "Сервис распознавания временно недоступен. Попробуйте ещё раз."
    )


def worker():
    import logging
    import time

    model()
    while True:
        try:
            cache.setex("folio:worker", 30, "ready")
            job = cache.blpop("folio:queue", timeout=5)
            if not job:
                continue
            key = job[1].decode()
            pcm = cache.getdel(key)
            if pcm:
                try:
                    value = recognise(pcm)
                except Exception:
                    logging.getLogger(__name__).exception("Speech recognition failed")
                    value = "!"
                cache.pipeline().rpush(key + ":result", value).expire(
                    key + ":result", 30
                ).execute()
        except redis.RedisError:
            time.sleep(2)


if __name__ == "__main__":
    worker()
