"""Tests for X-Engine-Token authentication."""


def test_missing_token_returns_401(auth_client):
    resp = auth_client.get("/projects")
    assert resp.status_code == 401
    body = resp.json()
    assert body["error"]["code"] == "UNAUTHORIZED"
    assert body["error"]["retryable"] is False


def test_wrong_token_returns_401(auth_client):
    resp = auth_client.get("/projects", headers={"x-engine-token": "wrong-token"})
    assert resp.status_code == 401


def test_correct_token_passes(auth_client, auth_headers):
    resp = auth_client.get("/projects", headers=auth_headers)
    assert resp.status_code == 200


def test_health_requires_no_token(auth_client):
    resp = auth_client.get("/health")
    assert resp.status_code == 200
