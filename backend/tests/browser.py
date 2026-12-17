"""Run the built SPA against an isolated API on an ephemeral loopback port."""

import os
import socket
import subprocess
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

import uvicorn

BACKEND = Path(__file__).resolve().parents[1]
WEB = BACKEND.parent / "frontend"


def run():
    if not (WEB / "dist/index.html").is_file():
        raise SystemExit("Build the frontend with npm run build first.")
    with TemporaryDirectory() as temp, socket.socket() as listener:
        os.environ.update(
            DEMO_MODE="1",
            DATABASE_URL="sqlite:///" + (Path(temp) / "browser.db").as_posix(),
            REDIS_URL="",
            JWT_SECRET="",
            ALLOW_TRANSLATION="0",
            ADMIN_EMAIL="",
            ADMIN_PASSWORD="",
            FOLIO_DB_HOST="",
        )
        sys.path.insert(0, str(BACKEND))
        from app.main import app
        from app.models import engine

        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
        thread = Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            for _ in range(150):
                if server.started:
                    break
                if not thread.is_alive():
                    raise RuntimeError("The test API exited early.")
                time.sleep(0.1)
            else:
                raise TimeoutError("The test API did not start.")
            env = {**os.environ, "FOLIO_TEST_URL": f"http://127.0.0.1:{port}/"}
            return subprocess.run(
                ["node", "--test", "tests/site.test.mjs"],
                cwd=WEB,
                env=env,
                timeout=160,
                check=False,
            ).returncode
        finally:
            server.should_exit = True
            thread.join(10)
            engine.dispose()


if __name__ == "__main__":
    sys.exit(run())
