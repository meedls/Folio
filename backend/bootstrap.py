"""Prepare the local Windows demo. Docker builds the same dependencies directly."""

import hashlib
import importlib.metadata
import os
import shutil
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent
FRONTEND = BACKEND.parent / "frontend"


def installed(requirements):
    for line in requirements.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        name, _, version = line.partition("==")
        try:
            if importlib.metadata.version(name.split("[")[0]) != version:
                return False
        except importlib.metadata.PackageNotFoundError:
            return False
    return True


def fingerprint(files):
    digest = hashlib.sha256()
    for path in sorted(files):
        digest.update(path.relative_to(FRONTEND).as_posix().encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()


def matches(path, value):
    return path.is_file() and path.read_text(encoding="ascii").strip() == value


def build_web():
    sources = [
        FRONTEND / name
        for name in (
            "index.html",
            "vite.config.ts",
            "tsconfig.json",
            "package.json",
            "package-lock.json",
        )
    ]
    dependencies = fingerprint(sources[-2:])
    for folder in ("public", "src"):
        sources.extend(
            path for path in (FRONTEND / folder).rglob("*") if path.is_file()
        )
    revision = fingerprint(sources)
    stamp = Path(sys.prefix) / ".folio-build"
    if (FRONTEND / "dist/index.html").is_file() and matches(stamp, revision):
        return
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        sys.exit("Install Node.js 24 and npm to build Folio.")
    lock = FRONTEND / "node_modules/.folio-deps"
    if not matches(lock, dependencies) or not (FRONTEND / "node_modules/vite").is_dir():
        subprocess.run([npm, "ci", "--no-audit", "--no-fund"], cwd=FRONTEND, check=True)
        lock.write_text(dependencies, encoding="ascii")
    subprocess.run([npm, "run", "build"], cwd=FRONTEND, check=True)
    stamp.write_text(revision, encoding="ascii")


def prepare():
    if sys.version_info[:2] != (3, 13) or sys.maxsize < 2**32:
        sys.exit("Folio requires 64-bit Python 3.13. Recreate .venv with that version.")
    if sys.prefix == sys.base_prefix:
        sys.exit("Run start.cmd or use a virtual environment.")
    requirements = BACKEND / "requirements.txt"
    if not installed(requirements):
        subprocess.run(
            [sys.executable, "-m", "pip", "install", "-r", str(requirements)],
            check=True,
        )
    build_web()
    if os.getenv("FOLIO_SKIP_MODELS") != "1":
        for helper in ("download_voice.py", "download_model.py"):
            if subprocess.run(
                [sys.executable, str(BACKEND / helper)], check=False
            ).returncode:
                print(
                    f"Optional step {helper} failed. Built-in tracks are still available."
                )


if __name__ == "__main__":
    prepare()
