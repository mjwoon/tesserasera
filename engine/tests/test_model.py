"""Model status in /health and /model/retry behavior (A5). Warmup is monkeypatched
so tests never download the real model."""
import app.main as main


def test_health_has_model_status(auth_client, auth_headers):
    resp = auth_client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert "model_status" in body
    assert "real_model" in body
    # warmup skipped in tests → not ready
    assert body["real_model"] is False


def test_model_retry_requires_token(auth_client):
    resp = auth_client.post("/model/retry")
    assert resp.status_code == 401


def test_model_retry_noop_when_ready(auth_client, auth_headers, monkeypatch):
    """If the model is already ready/progressing, retry is a no-op (no restart)."""
    called = {"warmup": False}
    monkeypatch.setattr(main, "get_model_status", lambda: ("ready", None))
    monkeypatch.setattr(main, "warmup_model", lambda: called.__setitem__("warmup", True))
    resp = auth_client.post("/model/retry", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["model_status"] == "ready"
    assert called["warmup"] is False


def test_model_retry_restarts_on_error(auth_client, auth_headers, monkeypatch):
    """After a failed download, retry restarts warmup and reports 'checking'."""
    monkeypatch.setattr(main, "get_model_status", lambda: ("error", "network down"))
    monkeypatch.setattr(main, "warmup_model", lambda: None)   # don't actually load
    resp = auth_client.post("/model/retry", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["model_status"] == "checking"
