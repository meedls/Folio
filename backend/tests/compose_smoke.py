"""Smoke-test a running local demo, including both speech engines."""

import json
import os
from urllib.request import Request, urlopen


def check_stack():
    base = f"http://127.0.0.1:{int(os.getenv('PORT', '8000'))}/"
    with urlopen(base, timeout=10) as response:
        assert b'id="root"' in response.read()
    with urlopen(base + "api/health", timeout=10) as response:
        assert json.load(response)["status"] == "ok"
    with urlopen(Request(base + "api/demo/student", data=b""), timeout=10) as response:
        token = json.load(response)["token"]

    def post(path, content, mime="application/json"):
        req = Request(
            base + "api/" + path,
            data=content,
            headers={"Authorization": "Bearer " + token, "Content-Type": mime},
        )
        with urlopen(req, timeout=60) as response:
            return response.read()

    assert post("voice", b'{"text":"This lesson is ready."}').startswith(b"RIFF")
    # Send silence so the worker is exercised without creating a student's attempt.
    assert (
        json.loads(post("speech", bytes(16000), "application/octet-stream"))["text"]
        == ""
    )
    print("Web, database, authentication, Kokoro and Vosk passed.")


if __name__ == "__main__":
    check_stack()
