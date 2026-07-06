"""CORS policy: local WebView origins allowed, external origins denied (S4)."""


def test_preflight_allowed_origin_gets_cors_headers(auth_client):
    """OPTIONS preflight from the vite dev origin is accepted with ACAO header."""
    resp = auth_client.options(
        "/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "x-engine-token",
        },
    )
    assert resp.status_code in (200, 204)
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_tauri_production_origin_allowed(auth_client):
    resp = auth_client.options(
        "/health",
        headers={
            "Origin": "tauri://localhost",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert resp.status_code in (200, 204)
    assert resp.headers.get("access-control-allow-origin") == "tauri://localhost"


def test_actual_get_has_acao_for_allowed_origin(auth_client, auth_headers):
    """A real GET from an allowed origin carries the ACAO header so the WebView can read it."""
    resp = auth_client.get("/health", headers={**auth_headers, "Origin": "http://localhost:5173"})
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_external_origin_denied(auth_client):
    """An external origin must NOT receive an ACAO header (S4: local WebView only)."""
    resp = auth_client.get("/health", headers={"Origin": "https://evil.example.com"})
    # Request still returns 200 (health is public) but the browser gets no ACAO,
    # so cross-origin JS from an external site cannot read the response.
    assert resp.headers.get("access-control-allow-origin") != "https://evil.example.com"
    assert resp.headers.get("access-control-allow-origin") is None
