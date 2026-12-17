"""Optional build step: pre-render public English samples using lameenc."""

import io
import json
import re
import wave
from pathlib import Path
from zipfile import ZipFile

from app.stories import library
from app.voice import SAMPLES, SPEAKERS, normalize, render, sample_key

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".checks" / "voice-cache"


def phrases():
    for word in [
        "lighthouse",
        "outside",
        "stairs",
        "habit",
        "harbour",
        "narrow",
        "sunset",
        "shore",
        "beam",
        "window",
        "coffee",
        "station",
        "train",
        "return",
        "river",
        "english",
        "hello",
        "world",
        "teacher",
        "practice",
    ]:
        yield normalize(word), "heart", False
    for _, _, _, body in library:
        for line in re.split(r"(?<=[.!?])\s+|(?<=[.!?]”)\s+|\n\n", body):
            yield normalize(line), "heart", False
    practice = ROOT / "frontend/src/phrases.json"
    for group in json.loads(practice.read_text(encoding="utf-8-sig")):
        for item in group["items"]:
            yield normalize(item["focus"]), "heart", False
            for name in SPEAKERS:
                for slow in (False, True):
                    yield normalize(item["text"]), name, slow


def encode(sound):
    import lameenc

    enc = lameenc.Encoder()
    enc.set_bit_rate(96)
    enc.set_in_sample_rate(24000)
    enc.set_channels(1)
    enc.set_quality(2)
    with wave.open(io.BytesIO(sound), "rb") as f:
        return bytes(enc.encode(f.readframes(f.getnframes())) + enc.flush())


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    lines = list(dict.fromkeys(phrases()))
    for index, args in enumerate(lines):
        path = CACHE / sample_key(*args)
        if not path.exists():
            audio = encode(render(*args))
            path.write_bytes(audio)
            print(index, len(lines), len(audio), *args, flush=True)
    tmp = SAMPLES.with_suffix(".tmp")
    with ZipFile(tmp, "w") as archive:
        for args in lines:
            key = sample_key(*args)
            archive.write(CACHE / key, key)
    tmp.replace(SAMPLES)
