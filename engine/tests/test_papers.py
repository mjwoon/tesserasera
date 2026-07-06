"""Tests for /papers CRUD (list, get, delete — ingest is group b)."""
from datetime import datetime, timezone


def _seed_paper(db, pid="1602.05629", title="Federated Learning", source_type="arxiv"):
    now = datetime.now(timezone.utc).isoformat()
    db.execute(
        "INSERT INTO papers (id, source_type, title, authors, year, abstract, "
        "summary_status, embed_status, created_at, updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?, 'pending', 'pending', ?, ?)",
        (pid, source_type, title, "McMahan et al.", 2016, "Abstract text", now, now),
    )
    db.commit()
    return pid


def test_list_papers_empty(client):
    resp = client.get("/papers")
    assert resp.status_code == 200
    assert resp.json() == []


def test_list_papers(client, db):
    _seed_paper(db, "p1", "Paper Alpha")
    _seed_paper(db, "p2", "Paper Beta")
    resp = client.get("/papers")
    assert resp.status_code == 200
    ids = [p["id"] for p in resp.json()]
    assert "p1" in ids
    assert "p2" in ids


def test_list_papers_filter_by_q(client, db):
    _seed_paper(db, "p1", "Federated Learning")
    _seed_paper(db, "p2", "Attention Is All You Need")
    resp = client.get("/papers", params={"q": "federated"})
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) == 1
    assert data[0]["id"] == "p1"


def test_list_papers_sort_by_title(client, db):
    _seed_paper(db, "p1", "Zebra Paper")
    _seed_paper(db, "p2", "Alpha Paper")
    resp = client.get("/papers", params={"sort": "title"})
    assert resp.status_code == 200
    titles = [p["title"] for p in resp.json()]
    assert titles == sorted(titles)


def test_list_papers_filter_by_project(client, db):
    _seed_paper(db, "p1", "Paper In Project")
    _seed_paper(db, "p2", "Paper Not In Project")
    create_resp = client.post("/projects", json={"name": "MyProject"})
    pid = create_resp.json()["id"]
    client.post("/papers/p1/link", json={"project_id": pid})

    resp = client.get("/papers", params={"project_id": pid})
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) == 1
    assert data[0]["id"] == "p1"


def test_get_paper(client, db):
    _seed_paper(db)
    resp = client.get("/papers/1602.05629")
    assert resp.status_code == 200
    data = resp.json()
    assert data["id"] == "1602.05629"
    assert data["title"] == "Federated Learning"
    assert data["projects"] == []
    assert data["summary"] is None


def test_get_paper_not_found(client):
    resp = client.get("/papers/9999.99999")
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "NOT_FOUND"


def test_get_paper_includes_projects(client, db):
    _seed_paper(db)
    create_resp = client.post("/projects", json={"name": "FL Project"})
    pid = create_resp.json()["id"]
    client.post("/papers/1602.05629/link", json={"project_id": pid})

    resp = client.get("/papers/1602.05629")
    assert resp.status_code == 200
    projs = resp.json()["projects"]
    assert len(projs) == 1
    assert projs[0]["name"] == "FL Project"


def test_delete_paper(client, db):
    _seed_paper(db)
    resp = client.delete("/papers/1602.05629")
    assert resp.status_code == 204

    resp = client.get("/papers/1602.05629")
    assert resp.status_code == 404


def test_delete_paper_not_found(client):
    resp = client.delete("/papers/ghost")
    assert resp.status_code == 404


def test_delete_paper_cascades_chunks(client, db):
    _seed_paper(db)
    now = datetime.now(timezone.utc).isoformat()
    db.execute(
        "INSERT INTO chunks (paper_id, kind, text, created_at) VALUES ('1602.05629', 'abstract', 'chunk text', ?)",
        (now,),
    )
    db.commit()
    count_before = db.execute("SELECT COUNT(*) FROM chunks WHERE paper_id = '1602.05629'").fetchone()[0]
    assert count_before == 1

    client.delete("/papers/1602.05629")

    count_after = db.execute("SELECT COUNT(*) FROM chunks WHERE paper_id = '1602.05629'").fetchone()[0]
    assert count_after == 0
