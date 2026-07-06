import os
# Never download the 500MB nomic model during tests (A5 warmup skip).
os.environ["TESSERA_SKIP_WARMUP"] = "1"

import sqlite3
import pytest
from fastapi.testclient import TestClient

from app.db import init_db, get_db
from app.auth import require_token
from app.main import app

TEST_TOKEN = "test-secret-token"


@pytest.fixture
def db():
    conn = sqlite3.connect(":memory:", check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    init_db(conn)
    yield conn
    conn.close()


@pytest.fixture
def client(db):
    async def override_get_db():
        yield db

    async def override_require_token():
        pass

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[require_token] = override_require_token

    with TestClient(app) as c:
        yield c

    app.dependency_overrides.clear()


@pytest.fixture
def auth_client(db, monkeypatch):
    """Client with real token validation (for auth tests)."""
    monkeypatch.setenv("ENGINE_TOKEN", TEST_TOKEN)

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as c:
        yield c

    app.dependency_overrides.clear()


@pytest.fixture
def auth_headers():
    return {"x-engine-token": TEST_TOKEN}
