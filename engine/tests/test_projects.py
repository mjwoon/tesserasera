"""Tests for /projects CRUD."""
from datetime import datetime, timezone


def _now():
    return datetime.now(timezone.utc).isoformat()


def test_list_projects_empty(client):
    resp = client.get("/projects")
    assert resp.status_code == 200
    assert resp.json() == []


def test_create_project(client):
    resp = client.post("/projects", json={"name": "FL Privacy", "color": "#4f46e5"})
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "FL Privacy"
    assert data["color"] == "#4f46e5"
    assert data["count"] == 0
    assert "id" in data
    assert "created_at" in data


def test_create_project_minimal(client):
    resp = client.post("/projects", json={"name": "Minimal"})
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "Minimal"
    assert data["description"] is None
    assert data["color"] is None


def test_list_projects_after_create(client):
    client.post("/projects", json={"name": "P1"})
    client.post("/projects", json={"name": "P2"})
    resp = client.get("/projects")
    assert resp.status_code == 200
    names = [p["name"] for p in resp.json()]
    assert "P1" in names
    assert "P2" in names


def test_get_project(client):
    create_resp = client.post("/projects", json={"name": "Testproject", "description": "desc"})
    pid = create_resp.json()["id"]

    resp = client.get(f"/projects/{pid}")
    assert resp.status_code == 200
    data = resp.json()
    assert data["project"]["id"] == pid
    assert data["project"]["name"] == "Testproject"
    assert data["recommendations"] == []
    assert data["papers"] == []


def test_get_project_not_found(client):
    resp = client.get("/projects/nonexistent-id")
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "NOT_FOUND"


def test_update_project(client):
    create_resp = client.post("/projects", json={"name": "Original"})
    pid = create_resp.json()["id"]

    resp = client.patch(f"/projects/{pid}", json={"name": "Updated", "color": "#ff0000"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "Updated"
    assert data["color"] == "#ff0000"


def test_update_project_partial(client):
    create_resp = client.post("/projects", json={"name": "Orig", "description": "Keep this"})
    pid = create_resp.json()["id"]

    resp = client.patch(f"/projects/{pid}", json={"name": "Renamed"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "Renamed"
    assert data["description"] == "Keep this"


def test_update_project_not_found(client):
    resp = client.patch("/projects/nope", json={"name": "X"})
    assert resp.status_code == 404


def test_delete_project(client):
    create_resp = client.post("/projects", json={"name": "ToDelete"})
    pid = create_resp.json()["id"]

    resp = client.delete(f"/projects/{pid}")
    assert resp.status_code == 204

    resp = client.get(f"/projects/{pid}")
    assert resp.status_code == 404


def test_delete_project_not_found(client):
    resp = client.delete("/projects/ghost")
    assert resp.status_code == 404


def test_project_count_reflects_links(client, db):
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).isoformat()

    # Insert paper directly
    db.execute(
        "INSERT INTO papers (id, source_type, title, authors, summary_status, embed_status, created_at, updated_at) "
        "VALUES ('p1', 'arxiv', 'Test Paper', 'Author', 'pending', 'pending', ?, ?)",
        (now, now),
    )
    db.commit()

    create_resp = client.post("/projects", json={"name": "WithLinks"})
    pid = create_resp.json()["id"]

    client.post(f"/papers/p1/link", json={"project_id": pid})

    resp = client.get("/projects")
    project = next(p for p in resp.json() if p["id"] == pid)
    assert project["count"] == 1
