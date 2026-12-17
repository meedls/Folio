"""Fetch the optional offline recognizer. Use the original release or its pinned mirror."""

import hashlib
from pathlib import Path
from shutil import copyfileobj
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile

name = "vosk-model-small-en-us-0.15"
dest = Path(__file__).parent / "model"
urls = [
    f"https://huggingface.co/ambind/{name}/resolve/fce51643869da71f41241c10a524f7d5c0fed16e/{name}_c_.zip",
    f"https://alphacephei.com/vosk/models/{name}.zip",
]


def download():
    if (dest / name / "graph/Gr.fst").exists() and (
        dest / name / "am/final.mdl"
    ).exists():
        return
    with TemporaryDirectory() as temp:
        path = Path(temp) / "model.zip"
        for url in urls:
            try:
                with urlopen(url, timeout=60) as source, path.open("wb") as file:
                    copyfileobj(source, file)
                if (
                    hashlib.sha256(path.read_bytes()).hexdigest()
                    != "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498"
                ):
                    raise ValueError("Invalid archive checksum")
                with ZipFile(path) as archive:
                    archive.extractall(dest)
                return
            except (OSError, ValueError) as error:
                print(error)
    raise RuntimeError("Could not install Vosk model")


if __name__ == "__main__":
    download()
