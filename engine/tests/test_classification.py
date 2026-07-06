"""Tests for GET /papers/{id}/classification and GET /projects/{id}/related."""
import numpy as np
from datetime import datetime, timezone


def _now():
    return datetime.now(timezone.utc).isoformat()


def _make_embedding(val: float = 0.5, dim: int = 768) -> bytes:
    arr = np.full(dim, val, dtype=np.float32)
    norm = np.linalg.norm(arr)
    return (arr / norm).tobytes()


def _seed_paper(db, pid: str, embed_status: str = "done", embedding: bytes = None):
    now = _now()
    db.execute(
        "INSERT INTO papers (id, source_type, title, authors, abstract, "
        "summary_status, embed_status, embed_source, created_at, updated_at) "
        "VALUES (?, 'arxiv', 'Test', 'A', 'Abstract', 'done', ?, 'abstract', ?, ?)",
        (pid, embed_status, now, now),
    )
    if embedding:
        db.execute(
            "INSERT INTO chunks (paper_id, seq, kind, text, embedding, created_at) VALUES (?, 0, 'abstract', 'Abstract', ?, ?)",
            (pid, embedding, now),
        )
    db.commit()


def _seed_project(db, pid: str, name: str = "Project", embedding: bytes = None):
    now = _now()
    db.execute(
        "INSERT INTO projects (id, name, description, color, embedding, created_at, updated_at) "
        "VALUES (?, ?, NULL, NULL, ?, ?, ?)",
        (pid, name, embedding, now, now),
    )
    db.commit()


# ── Classification tests ──────────────────────────────────────────────────


def test_classification_not_ready_when_embed_pending(client, db):
    _seed_paper(db, "p1", embed_status="pending")
    resp = client.get("/papers/p1/classification")
    assert resp.status_code == 200
    data = resp.json()
    assert data["ready"] is False
    assert data["classifications"] == []


def test_classification_not_found(client):
    resp = client.get("/papers/ghost/classification")
    assert resp.status_code == 404


def test_classification_ready_no_projects(client, db):
    emb = _make_embedding()
    _seed_paper(db, "p1", embed_status="done", embedding=emb)
    resp = client.get("/papers/p1/classification")
    assert resp.status_code == 200
    data = resp.json()
    assert data["ready"] is True
    assert data["classifications"] == []


def test_classification_returns_top2(client, db):
    paper_emb = _make_embedding(val=0.5)
    _seed_paper(db, "p1", embed_status="done", embedding=paper_emb)

    # Three projects with embeddings
    _seed_project(db, "proj1", "FL Project", embedding=_make_embedding(val=0.5))  # same dir → high sim
    _seed_project(db, "proj2", "NLP Project", embedding=_make_embedding(val=0.3))
    _seed_project(db, "proj3", "CV Project", embedding=_make_embedding(val=0.1))

    resp = client.get("/papers/p1/classification")
    assert resp.status_code == 200
    data = resp.json()
    assert data["ready"] is True
    classes = data["classifications"]
    assert len(classes) <= 2  # top-2 only
    assert all("project_id" in c for c in classes)
    assert all("score" in c for c in classes)
    assert all("recommended" in c for c in classes)
    # Should be sorted by score descending
    if len(classes) == 2:
        assert classes[0]["score"] >= classes[1]["score"]


def test_classification_not_saved(client, db):
    """Classification is ephemeral — calling it twice gives same result, no DB side effect."""
    paper_emb = _make_embedding(val=0.5)
    _seed_paper(db, "p1", embed_status="done", embedding=paper_emb)
    _seed_project(db, "proj1", "FL", embedding=_make_embedding(val=0.5))

    resp1 = client.get("/papers/p1/classification")
    resp2 = client.get("/papers/p1/classification")
    assert resp1.json() == resp2.json()

    # No new tables or data should be created
    link_count = db.execute("SELECT COUNT(*) FROM links").fetchone()[0]
    assert link_count == 0


def test_classification_project_without_embedding_excluded(client, db):
    """Projects without embeddings are excluded from classification."""
    paper_emb = _make_embedding()
    _seed_paper(db, "p1", embed_status="done", embedding=paper_emb)
    _seed_project(db, "proj_no_emb", "No Embed", embedding=None)  # no embedding

    resp = client.get("/papers/p1/classification")
    assert resp.status_code == 200
    data = resp.json()
    assert data["ready"] is True
    assert data["classifications"] == []


# ── Related papers tests ──────────────────────────────────────────────────


def test_related_project_not_found(client):
    resp = client.get("/projects/ghost/related")
    assert resp.status_code == 404


def test_related_project_no_embedding(client, db):
    _seed_project(db, "proj1", embedding=None)
    resp = client.get("/projects/proj1/related")
    assert resp.status_code == 200
    assert resp.json()["candidates"] == []


def test_related_returns_unlinked_papers(client, db):
    proj_emb = _make_embedding(val=0.5)
    _seed_project(db, "proj1", embedding=proj_emb)

    paper_emb = _make_embedding(val=0.5)
    _seed_paper(db, "p1", embed_status="done", embedding=paper_emb)
    _seed_paper(db, "p2", embed_status="done", embedding=_make_embedding(val=0.2))

    resp = client.get("/projects/proj1/related")
    assert resp.status_code == 200
    candidates = resp.json()["candidates"]
    assert len(candidates) == 2
    pids = [c["paper_id"] for c in candidates]
    assert "p1" in pids
    assert "p2" in pids
    # Sorted by sim descending
    assert candidates[0]["sim"] >= candidates[1]["sim"]


def test_related_excludes_already_linked_papers(client, db):
    proj_emb = _make_embedding(val=0.5)
    _seed_project(db, "proj1", embedding=proj_emb)

    emb = _make_embedding(val=0.5)
    _seed_paper(db, "p1", embed_status="done", embedding=emb)
    _seed_paper(db, "p2", embed_status="done", embedding=emb)

    # Link p1 to proj1
    now = _now()
    db.execute(
        "INSERT INTO links (paper_id, project_id, created_at) VALUES ('p1', 'proj1', ?)", (now,)
    )
    db.commit()

    resp = client.get("/projects/proj1/related")
    candidates = resp.json()["candidates"]
    pids = [c["paper_id"] for c in candidates]
    assert "p1" not in pids
    assert "p2" in pids


def test_related_limit_param(client, db):
    proj_emb = _make_embedding()
    _seed_project(db, "proj1", embedding=proj_emb)
    for i in range(5):
        _seed_paper(db, f"p{i}", embed_status="done", embedding=_make_embedding(val=0.1 * (i + 1)))

    resp = client.get("/projects/proj1/related", params={"limit": 2})
    assert resp.status_code == 200
    assert len(resp.json()["candidates"]) <= 2


def test_related_candidate_structure(client, db):
    proj_emb = _make_embedding()
    _seed_project(db, "proj1", embedding=proj_emb)
    _seed_paper(db, "p1", embed_status="done", embedding=_make_embedding())

    resp = client.get("/projects/proj1/related")
    c = resp.json()["candidates"][0]
    assert "paper_id" in c
    assert "title" in c
    assert "authors" in c
    assert "sim" in c
