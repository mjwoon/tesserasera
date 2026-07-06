"""Tests for POST /search — hybrid RRF search."""
import struct
from datetime import datetime, timezone
from unittest.mock import patch, AsyncMock

import numpy as np
import pytest

from app.services.search_svc import hybrid_search


def _now():
    return datetime.now(timezone.utc).isoformat()


def _make_embedding(dim: int = 768, val: float = 0.1) -> bytes:
    """Create a normalized float32 embedding blob."""
    arr = np.full(dim, val, dtype=np.float32)
    norm = np.linalg.norm(arr)
    arr = arr / norm
    return arr.tobytes()


def _seed_paper_with_embed(db, pid: str, title: str, abstract: str, embedding: bytes):
    """Insert paper + abstract chunk with embedding, embed_status='done'."""
    now = _now()
    db.execute(
        "INSERT INTO papers (id, source_type, title, authors, abstract, "
        "summary_status, embed_status, embed_source, created_at, updated_at) "
        "VALUES (?, 'arxiv', ?, 'Author', ?, 'done', 'done', 'abstract', ?, ?)",
        (pid, title, abstract, now, now),
    )
    db.execute(
        "INSERT INTO chunks (paper_id, seq, kind, text, embedding, created_at) "
        "VALUES (?, 0, 'abstract', ?, ?, ?)",
        (pid, abstract, embedding, now),
    )
    db.commit()


def _fake_query_embed(dim: int = 768, val: float = 0.1) -> bytes:
    arr = np.full(dim, val, dtype=np.float32)
    norm = np.linalg.norm(arr)
    return (arr / norm).tobytes()


# ── Unit tests: hybrid_search directly ────────────────────────────────────


def test_hybrid_search_empty_db(db):
    q_emb = _fake_query_embed()
    results = hybrid_search(db, q_emb, "machine learning")
    assert results == []


def test_hybrid_search_returns_results(db):
    emb = _make_embedding()
    _seed_paper_with_embed(db, "p1", "Federated Learning Survey", "privacy distributed", emb)
    q_emb = _fake_query_embed()
    results = hybrid_search(db, q_emb, "federated")
    assert len(results) >= 1
    assert results[0]["paper_id"] == "p1"
    assert "rank" in results[0]
    assert "score" in results[0]
    assert results[0]["why"] in ("semantic", "keyword", "both")


def test_hybrid_search_result_structure(db):
    emb = _make_embedding()
    _seed_paper_with_embed(db, "p1", "Test Paper", "Some abstract", emb)
    results = hybrid_search(db, _fake_query_embed(), "test")
    r = results[0]
    assert "rank" in r
    assert "paper_id" in r
    assert "title" in r
    assert "authors" in r
    assert "score" in r
    assert "why" in r
    assert "projects" in r


def test_hybrid_search_why_semantic_when_vector_wins(db):
    """When a paper is only in vector results (no BM25 match), why='semantic'."""
    emb = _make_embedding(val=0.5)
    q_emb = _make_embedding(val=0.5)  # very similar → high cosine
    _seed_paper_with_embed(db, "p1", "No BM25 match xyzzy", "Some text xyzzy", emb)
    # Use a query that won't match FTS (FTS5 requires indexed tokens)
    results = hybrid_search(db, q_emb, "zyxwvuts_no_match_token_9999")
    if results:
        # If no BM25 match, the paper's bm25_rank is fallback → vector_rank < bm25_rank → semantic
        assert results[0]["why"] == "semantic"


def test_hybrid_search_limit(db):
    for i in range(5):
        emb = _make_embedding(val=0.1 + i * 0.01)
        _seed_paper_with_embed(db, f"p{i}", f"Paper {i}", f"abstract content paper {i}", emb)
    results = hybrid_search(db, _fake_query_embed(), "abstract", limit=3)
    assert len(results) <= 3


def test_hybrid_search_rank_starts_at_1(db):
    emb = _make_embedding()
    _seed_paper_with_embed(db, "p1", "Paper 1", "machine learning", emb)
    _seed_paper_with_embed(db, "p2", "Paper 2", "deep learning neural", emb)
    results = hybrid_search(db, _fake_query_embed(), "learning", limit=10)
    ranks = [r["rank"] for r in results]
    assert ranks[0] == 1
    assert ranks == list(range(1, len(ranks) + 1))


def test_hybrid_search_excludes_papers_without_embeddings(db):
    """Papers without embed_status='done' or no embedding blob are excluded."""
    now = _now()
    db.execute(
        "INSERT INTO papers (id, source_type, title, authors, abstract, "
        "summary_status, embed_status, created_at, updated_at) "
        "VALUES ('no_emb', 'arxiv', 'No Embed Paper', 'A', 'content', 'done', 'pending', ?, ?)",
        (now, now),
    )
    db.commit()
    results = hybrid_search(db, _fake_query_embed(), "content")
    pids = [r["paper_id"] for r in results]
    assert "no_emb" not in pids


# ── HTTP endpoint tests ────────────────────────────────────────────────────


def test_search_endpoint_empty(client, monkeypatch):
    async def mock_embed_query(query: str) -> bytes:
        return _fake_query_embed()
    monkeypatch.setattr("app.routers.search.embed_query", mock_embed_query)
    resp = client.post("/search", json={"query": "test", "limit": 10})
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 0
    assert data["results"] == []
    assert data["query"] == "test"


def test_search_endpoint_returns_results(client, db, monkeypatch):
    emb = _make_embedding()
    _seed_paper_with_embed(db, "p1", "Neural Networks", "deep learning content", emb)

    async def mock_embed_query(query: str) -> bytes:
        return emb  # same as doc → high cosine

    monkeypatch.setattr("app.routers.search.embed_query", mock_embed_query)
    resp = client.post("/search", json={"query": "deep learning", "limit": 10})
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 1
    assert data["results"][0]["paper_id"] == "p1"
