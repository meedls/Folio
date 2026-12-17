"""Local demo entry point for Windows."""

import os
import secrets
import threading
import time
import webbrowser
from pathlib import Path
from urllib.request import urlopen

import uvicorn

address = "127.0.0.1"
port = int(os.getenv("PORT", "8000"))
url = f"http://{address}:{port}/"


def open_when_ready():
    for _ in range(50):
        try:
            with urlopen(url + "api/config", timeout=1) as response:
                if response.status == 200:
                    webbrowser.open(url)
                    return
        except OSError:
            time.sleep(0.2)


if __name__ == "__main__":
    os.environ.setdefault("DEMO_MODE", "1")
    if not os.getenv("JWT_SECRET"):
        key = Path(__file__).with_name(".local-jwt")
        if not key.exists():
            key.write_text(secrets.token_hex(32), encoding="ascii")
        os.environ["JWT_SECRET"] = key.read_text(encoding="ascii").strip()
    if os.getenv("OPEN_BROWSER", "1") == "1":
        threading.Thread(target=open_when_ready, daemon=True).start()
    uvicorn.run("app.main:app", host=address, port=port)
