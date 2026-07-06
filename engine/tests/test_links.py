"""Tests for link CRUD: POST /papers/{id}/link, PATCH /links/{id}, DELETE /links/{id}."""
from datetime import datetime, timezone


def _seed_paper(db, pid="p1"):
    now = datetime.now(timezone.utc).isoformat()
    db.execute(
        "INSERT INTO papers (id, source_type, title, authors, summary_status, embed_status, created_at, updated_at) "
        "VALUES (?, 'arxiv', 'Test Paper', 'Author', 'pending', 'pending', ?, ?)",
        (pid, now, now),
    )
    db.commit()


def _create_project(client, name="Project"):
    resp = client.post("/projects", json={"name": name})
    assert resp.status_code == 201
    return resp.json()["id"]


def test_create_link(client, db):
    _seed_paper(db)
    pid = _create_project(client)

    resp = client.post("/papers/p1/link", json={
        "project_id": pid,
        "rationale": "Very relevant",
        "relevance_section": "Methods",
    })
    assert resp.status_code == 201
    data = resp.json()
    assert data["paper_id"] == "p1"
    assert data["project_id"] == pid
    assert data["rationale"] == "Very relevant"
    assert data["relevance_section"] == "Methods"
    assert "id" in data


def test_create_link_minimal(client, db):
    _seed_paper(db)
    pid = _create_project(client)

    resp = client.post("/papers/p1/link", json={"project_id": pid})
    assert resp.status_code == 201
    data = resp.json()
    assert data["rationale"] is None
    assert data["relevance_section"] is None


def test_duplicate_link_returns_409(client, db):
    _seed_paper(db)
    pid = _create_project(client)

    client.post("/papers/p1/link", json={"project_id": pid})
    resp = client.post("/papers/p1/link", json={"project_id": pid})
    assert resp.status_code == 409


def test_create_link_paper_not_found(client):
    pid = _create_project(client)
    resp = client.post("/papers/ghost/link", json={"project_id": pid})
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "NOT_FOUND"


def test_create_link_project_not_found(client, db):
    _seed_paper(db)
    resp = client.post("/papers/p1/link", json={"project_id": "nonexistent"})
    assert resp.status_code == 404


def test_update_link(client, db):
    _seed_paper(db)
    pid = _create_project(client)
    create_resp = client.post("/papers/p1/link", json={"project_id": pid, "rationale": "Old note"})
    link_id = create_resp.json()["id"]

    resp = client.patch(f"/links/{link_id}", json={"rationale": "Updated note"})
    assert resp.status_code == 200
    assert resp.json()["rationale"] == "Updated note"


def test_update_link_partial(client, db):
    _seed_paper(db)
    pid = _create_project(client)
    create_resp = client.post("/papers/p1/link", json={
        "project_id": pid,
        "rationale": "Keep this",
        "relevance_section": "Results",
    })
    link_id = create_resp.json()["id"]

    resp = client.patch(f"/links/{link_id}", json={"relevance_section": "Methods"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["rationale"] == "Keep this"
    assert data["relevance_section"] == "Methods"


def test_update_link_not_found(client):
    resp = client.patch("/links/99999", json={"rationale": "x"})
    assert resp.status_code == 404


def test_delete_link(client, db):
    _seed_paper(db)
    pid = _create_project(client)
    create_resp = client.post("/papers/p1/link", json={"project_id": pid})
    link_id = create_resp.json()["id"]

    resp = client.delete(f"/links/{link_id}")
    assert resp.status_code == 204

    resp = client.patch(f"/links/{link_id}", json={"rationale": "x"})
    assert resp.status_code == 404


def test_delete_link_not_found(client):
    resp = client.delete("/links/99999")
    assert resp.status_code == 404


def test_project_detail_shows_linked_paper(client, db):
    _seed_paper(db)
    pid = _create_project(client)
    client.post("/papers/p1/link", json={"project_id": pid, "rationale": "Relevant"})

    resp = client.get(f"/projects/{pid}")
    assert resp.status_code == 200
    papers = resp.json()["papers"]
    assert len(papers) == 1
    assert papers[0]["id"] == "p1"
    assert papers[0]["link"]["rationale"] == "Relevant"
