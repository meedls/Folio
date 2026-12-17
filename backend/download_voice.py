"""Install the offline English Kokoro voice pack from a verified archive."""

import hashlib
import tarfile
import time
from pathlib import Path
from shutil import copyfileobj
from tempfile import TemporaryDirectory
from urllib.request import urlopen

NAME = "kokoro-int8-multi-lang-v1_0"
SHA256 = "72c347230107ef8a31098ec4d468a605244beef5f1ed00db97efa13518800653"
URL = (
    f"https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{NAME}.tar.bz2"
)
ROOT = Path(__file__).resolve().parent / "model"


def install(archive: Path):
    with archive.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA256:
            raise ValueError("Invalid Kokoro archive checksum")
    ROOT.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=ROOT) as folder:
        with tarfile.open(archive, mode="r:bz2") as package:
            package.extractall(folder, filter="data")
        voice = Path(folder) / NAME
        if not (voice / "voices.bin").is_file() or not list(voice.glob("*.onnx")):
            raise ValueError("The voice pack is incomplete")
        (voice / ".ready").write_text(SHA256, encoding="ascii")
        # No partial model directory is visible to the running application.
        voice.rename(ROOT / NAME)


def download():
    if (ROOT / NAME / ".ready").is_file():
        return
    print("Downloading Kokoro English voices (126 MiB)...", flush=True)
    with TemporaryDirectory() as temp:
        path = Path(temp) / "kokoro.tar.bz2"
        for attempt in range(3):
            try:
                with urlopen(URL, timeout=90) as source, path.open("wb") as target:
                    copyfileobj(source, target)
                install(path)
                return
            except (OSError, ValueError) as error:
                print(error, flush=True)
                if attempt == 2:
                    raise
                time.sleep(2)


if __name__ == "__main__":
    download()
