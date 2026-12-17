import os
from tempfile import TemporaryDirectory

import pytest

tmp = TemporaryDirectory()
os.environ.update(
    DEMO_MODE="1",
    DATABASE_URL=os.getenv("TEST_DATABASE_URL", f"sqlite:///{tmp.name}/test.db"),
    ALLOW_TRANSLATION="0",
    ADMIN_EMAIL="",
    ADMIN_PASSWORD="",
    REDIS_URL=os.getenv("TEST_REDIS_URL", ""),
)


@pytest.fixture(scope="session")
def client():
    from app.main import app
    from app.models import engine
    from fastapi.testclient import TestClient

    with TestClient(app) as c:
        yield c
    engine.dispose()
    tmp.cleanup()


@pytest.fixture
def as_role(client):
    def login(role="student"):
        r = client.post("/api/demo/" + role)
        assert r.status_code == 200
        return {"Authorization": "Bearer " + r.json()["token"]}

    return login
