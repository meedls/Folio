"""Local English narration. Only built-in course material has a disk cache."""

import hashlib
import io
import logging
import re
import threading
import unicodedata
import wave
from functools import lru_cache
from pathlib import Path
from typing import Literal
from zipfile import ZipFile

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from .auth import Me
from .models import BASE

router = APIRouter(tags=["Озвучка"])
Voice = Literal["heart", "michael", "emma", "daniel"]
# Speaker IDs from the Kokoro v1.0 voices.bin bundle.
SPEAKERS = {
    "heart": (3, "en-us"),
    "michael": (16, "en-us"),
    "emma": (21, "en"),
    "daniel": (24, "en"),
}
MODEL = BASE / "model" / "kokoro-int8-multi-lang-v1_0"
SAMPLES = Path(__file__).with_name("voice_samples.zip")
# eSpeak's phonemizer is shared across instances. Serialize calls including voice changes.
_lock = threading.Lock()
_slots = threading.BoundedSemaphore(4)


class Utterance(BaseModel):
    text: str = Field(min_length=1, max_length=240)
    voice: Voice = "heart"
    slow: bool = False


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = text.translate(
        str.maketrans(
            {"’": "'", "‘": "'", "“": '"', "”": '"', "—": ", ", "–": "-", "\u00ad": ""}
        )
    )
    text = " ".join(
        re.sub(r"""[^a-zA-Z0-9éÉàèïüçùÀÈÏÜÇÙ .,?!:;'"%$£&/()\-\s]""", " ", text).split()
    )
    text = text.strip(' "')
    if not re.search("[a-zA-Z]", text):
        raise ValueError("Для озвучки нужен английский текст.")
    if len(text) > 240 or sum(c.isdigit() for c in text) > 24:
        raise ValueError("Разделите текст на более короткие фразы.")
    if text[-1] not in ".!?":
        text = text.rstrip(",;:") + "."
    return text


def sample_key(text: str, voice: Voice = "heart", slow: bool = False) -> str:
    key = hashlib.sha256(text.encode("utf-8")).hexdigest() + ".mp3"
    if voice == "heart" and not slow:
        return key
    return voice + ("-slow-" if slow else "-") + key


@lru_cache(maxsize=1)
def _samples():
    return ZipFile(SAMPLES) if SAMPLES.is_file() else None


@lru_cache(maxsize=2)
def _engine(locale: str):
    if not (MODEL / "model.int8.onnx").is_file():
        raise FileNotFoundError("Run python download_voice.py")
    import sherpa_onnx as sherpa

    voice = sherpa.OfflineTtsKokoroModelConfig(
        model=str(MODEL / "model.int8.onnx"),
        voices=str(MODEL / "voices.bin"),
        tokens=str(MODEL / "tokens.txt"),
        data_dir=str(MODEL / "espeak-ng-data"),
        lang=locale,
    )
    config = sherpa.OfflineTtsConfig(
        model=sherpa.OfflineTtsModelConfig(kokoro=voice, num_threads=4),
        max_num_sentences=1,
        silence_scale=0.65,
    )
    if not config.validate():
        raise RuntimeError("Invalid Kokoro model configuration")
    return sherpa.OfflineTts(config)


def render(text: str, voice: Voice = "heart", slow: bool = False) -> bytes:
    import numpy as np

    sid, locale = SPEAKERS[voice]
    audio = _engine(locale).generate(text, sid=sid, speed=0.77 if slow else 0.96)
    samples = np.asarray(audio.samples, dtype=np.float32)
    if not samples.size or audio.sample_rate != 24000 or not np.isfinite(samples).all():
        raise RuntimeError("Empty synthesis")
    # Set a comfortable, consistent peak and keep a little space around final consonants.
    peak = float(np.max(np.abs(samples)))
    if peak < 0.001:
        raise RuntimeError("Silent synthesis")
    samples *= min(0.82 / peak, 3.0)
    pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes()
    data = io.BytesIO()
    with wave.open(data, "wb") as file:
        file.setparams((1, 2, 24000, 0, "NONE", ""))
        file.writeframes(pcm)
    return data.getvalue()


@lru_cache(maxsize=48)
def _cached(text: str, voice: Voice, slow: bool):
    return render(text, voice, slow)


def synthesize(data: Utterance) -> tuple[bytes, str]:
    text = normalize(data.text)
    if samples := _samples():
        try:
            return samples.read(sample_key(text, data.voice, data.slow)), "audio/mpeg"
        except KeyError:
            pass
    if not _slots.acquire(blocking=False):
        raise HTTPException(429, "Все голоса заняты. Повторите через несколько секунд.")
    try:
        with _lock:
            return _cached(text, data.voice, data.slow), "audio/wav"
    finally:
        _slots.release()


@router.post(
    "/voice",
    response_class=Response,
    responses={200: {"content": {"audio/mpeg": {}, "audio/wav": {}}}},
)
def voice_audio(data: Utterance, user: Me):
    try:
        sound, mime = synthesize(data)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except (RuntimeError, ImportError, OSError) as exc:
        logging.getLogger(__name__).warning(
            "Kokoro unavailable: %s", type(exc).__name__
        )
        raise HTTPException(503, "Английские голоса недоступны на сервере.") from exc
    return Response(
        content=sound, media_type=mime, headers={"Cache-Control": "private, no-store"}
    )
