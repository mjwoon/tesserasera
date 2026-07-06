"""Tests for POST /papers/ingest and background tasks."""
import json
import tempfile
import sqlite3
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import respx
import httpx
import pytest

from app.db import init_db, get_connection
from app.services.arxiv import ARXIV_API


_ATOM_TEMPLATE = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/{arxiv_id}v1</id>
    <title>{title}</title>
    <summary>{abstract}</summary>
    <published>2016-02-17T00:00:00Z</published>
    <author><name>Brendan McMahan</name></author>
    <author><name>Eider Moore</name></author>
    <author><name>Daniel Ramage</name></author>
  </entry>
</feed>"""

_ATOM_EMPTY = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
</feed>"""

_ATOM_ERROR = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/9999.00000v1</id>
    <title>Error</title>
    <summary>Error</summary>
  </entry>
</feed>"""


def _mock_arxiv_ok(arxiv_id="1602.05629", title="Federated Learning", abstract="We study communication-efficient..."):
    return _ATOM_TEMPLATE.format(arxiv_id=arxiv_id, title=title, abstract=abstract)


@pytest.fixture
def no_bg(monkeypatch):
    """Patch background task functions to no-ops to avoid nomic/LLM calls in tests."""
    monkeypatch.setattr("app.routers.ingest._run_summary", lambda *a, **kw: None)
    monkeypatch.setattr("app.routers.ingest._run_embed", lambda *a, **kw: None)


# ── HTTP contract tests ────────────────────────────────────────────────────


@respx.mock
def test_ingest_success_returns_202(client, no_bg):
    respx.get(ARXIV_API).mock(return_value=httpx.Response(200, text=_mock_arxiv_ok()))
    resp = client.post("/papers/ingest", json={"arxiv_id": "1602.05629"})
    assert resp.status_code == 202
    data = resp.json()
    assert data["duplicate"] is False
    paper = data["paper"]
    assert paper["id"] == "1602.05629"
    assert paper["source_type"] == "arxiv"
    assert paper["title"] == "Federated Learning"
    assert "McMahan" in paper["authors"]
    assert paper["summary_status"] == "pending"
    assert paper["embed_status"] == "pending"


@respx.mock
def test_ingest_returns_paper_source_url(client, no_bg):
    respx.get(ARXIV_API).mock(return_value=httpx.Response(200, text=_mock_arxiv_ok()))
    resp = client.post("/papers/ingest", json={"arxiv_id": "1602.05629"})
    assert resp.status_code == 202
    assert resp.json()["paper"]["source_url"] == "https://arxiv.org/abs/1602.05629"


@respx.mock
def test_ingest_duplicate_returns_200(client, no_bg):
    respx.get(ARXIV_API).mock(return_value=httpx.Response(200, text=_mock_arxiv_ok()))
    # First ingest
    resp1 = client.post("/papers/ingest", json={"arxiv_id": "1602.05629"})
    assert resp1.status_code == 202
    # Second ingest (duplicate)
    resp2 = client.post("/papers/ingest", json={"arxiv_id": "1602.05629"})
    assert resp2.status_code == 200
    data2 = resp2.json()
    assert data2["duplicate"] is True
    assert data2["paper"]["id"] == "1602.05629"


@respx.mock
def test_ingest_arxiv_not_found(client, no_bg):
    respx.get(ARXIV_API).mock(return_value=httpx.Response(200, text=_ATOM_ERROR))
    resp = client.post("/papers/ingest", json={"arxiv_id": "9999.00000"})
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "ARXIV_NOT_FOUND"


@respx.mock
def test_ingest_arxiv_empty_feed(client, no_bg):
    respx.get(ARXIV_API).mock(return_value=httpx.Response(200, text=_ATOM_EMPTY))
    resp = client.post("/papers/ingest", json={"arxiv_id": "0000.00000"})
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "ARXIV_NOT_FOUND"


@respx.mock
def test_ingest_arxiv_server_error(client, no_bg):
    respx.get(ARXIV_API).mock(return_value=httpx.Response(503))
    resp = client.post("/papers/ingest", json={"arxiv_id": "1602.05629"})
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "ARXIV_UNREACHABLE"
    assert resp.json()["error"]["retryable"] is True


@respx.mock
def test_ingest_arxiv_timeout(client, no_bg):
    respx.get(ARXIV_API).mock(side_effect=httpx.TimeoutException("timeout"))
    resp = client.post("/papers/ingest", json={"arxiv_id": "1602.05629"})
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "ARXIV_UNREACHABLE"


@respx.mock
def test_ingest_stores_paper_in_db(client, db, no_bg):
    respx.get(ARXIV_API).mock(return_value=httpx.Response(200, text=_mock_arxiv_ok()))
    client.post("/papers/ingest", json={"arxiv_id": "1602.05629"})
    row = db.execute("SELECT * FROM papers WHERE id = '1602.05629'").fetchone()
    assert row is not None
    assert row["title"] == "Federated Learning"
    assert row["year"] == 2016


# ── summary:regenerate ─────────────────────────────────────────────────────


def _seed(db, pid="p1"):
    now = datetime.now(timezone.utc).isoformat()
    db.execute(
        "INSERT INTO papers (id, source_type, title, authors, abstract, "
        "summary_status, embed_status, created_at, updated_at) "
        "VALUES (?, 'arxiv', 'T', 'A', 'Abstract text', 'failed', 'done', ?, ?)",
        (pid, now, now),
    )
    db.commit()


def test_regenerate_summary_returns_202(client, db, monkeypatch):
    monkeypatch.setattr("app.routers.ingest._run_summary", lambda *a, **kw: None)
    _seed(db)
    resp = client.post("/papers/p1/summary:regenerate")
    assert resp.status_code == 202
    assert resp.json()["summary_status"] == "processing"


def test_regenerate_summary_not_found(client, monkeypatch):
    monkeypatch.setattr("app.routers.ingest._run_summary", lambda *a, **kw: None)
    resp = client.post("/papers/ghost/summary:regenerate")
    assert resp.status_code == 404


# ── Background task unit tests (direct calls, file-based temp DB) ──────────


async def test_run_embed_updates_db(monkeypatch):
    """_run_embed: sets embed_status=done, creates chunk with embedding."""
    fake_embedding = b"\x00" * (768 * 4)  # 768 float32 zeros

    async def mock_embed(text: str) -> bytes:
        return fake_embedding

    monkeypatch.setattr("app.services.embed.embed_document", mock_embed)

    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as f:
        db_path = f.name

    from pathlib import Path
    conn = get_connection(Path(db_path))
    init_db(conn)
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT INTO papers (id, source_type, title, authors, abstract, "
        "summary_status, embed_status, created_at, updated_at) "
        "VALUES ('p1', 'arxiv', 'T', 'A', 'Test abstract', 'pending', 'pending', ?, ?)",
        (now, now),
    )
    conn.commit()
    conn.close()

    import app.routers.ingest as ingest_module
    monkeypatch.setattr(ingest_module, "DB_PATH", Path(db_path))
    await ingest_module._run_embed("p1", "Test abstract")

    conn = get_connection(Path(db_path))
    row = conn.execute("SELECT embed_status, embed_source FROM papers WHERE id = 'p1'").fetchone()
    assert row["embed_status"] == "done"
    assert row["embed_source"] == "abstract"
    chunk = conn.execute("SELECT * FROM chunks WHERE paper_id = 'p1' AND kind = 'abstract'").fetchone()
    assert chunk is not None
    assert len(chunk["embedding"]) == 768 * 4
    conn.close()


async def test_run_summary_updates_db(monkeypatch):
    """_run_summary: sets summary_status=done, stores JSON in papers.summary."""
    fake_summary = {
        "tldr": "Short summary",
        "contribution": "Main contribution",
        "method": "Method desc",
        "results": "Key results",
        "model": "claude-haiku",
        "generated_at": "2026-01-01T00:00:00",
    }

    async def mock_generate(title: str, abstract: str) -> dict:
        return fake_summary

    monkeypatch.setattr("app.services.llm.generate_summary", mock_generate)

    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as f:
        db_path = f.name

    from pathlib import Path
    conn = get_connection(Path(db_path))
    init_db(conn)
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT INTO papers (id, source_type, title, authors, abstract, "
        "summary_status, embed_status, created_at, updated_at) "
        "VALUES ('p2', 'arxiv', 'T', 'A', 'Abstract', 'pending', 'pending', ?, ?)",
        (now, now),
    )
    conn.commit()
    conn.close()

    import app.routers.ingest as ingest_module
    monkeypatch.setattr(ingest_module, "DB_PATH", Path(db_path))
    await ingest_module._run_summary("p2", "T", "Abstract")

    conn = get_connection(Path(db_path))
    row = conn.execute("SELECT summary_status, summary FROM papers WHERE id = 'p2'").fetchone()
    assert row["summary_status"] == "done"
    parsed = json.loads(row["summary"])
    assert parsed["tldr"] == "Short summary"
    conn.close()
