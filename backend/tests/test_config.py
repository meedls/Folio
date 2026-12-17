import pytest
from app import models
from sqlalchemy.engine import make_url


def test_compose_secrets(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("FOLIO_DB_HOST", "db")
    monkeypatch.delenv("POSTGRES_PASSWORD", raising=False)
    monkeypatch.delenv("JWT_SECRET", raising=False)
    monkeypatch.setattr(models, "DEMO", False)
    with pytest.raises(ValueError, match="POSTGRES_PASSWORD"):
        models.connection_string()
    secret = "test@%/12:3#?a"
    monkeypatch.setenv("POSTGRES_PASSWORD", secret)
    with pytest.raises(ValueError, match="JWT_SECRET"):
        models.connection_string()
    monkeypatch.setenv("JWT_SECRET", "x" * 64)
    url = make_url(models.connection_string())
    assert url.host == "db" and url.password == secret and url.database == "folio"
