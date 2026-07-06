import os
import threading
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .auth import require_token
from .db import get_connection, init_db
from .errors import APIError, api_error_handler
from .routers import projects, papers, links, ingest, search, classification
from .services.embed import get_model_status, warmup_model

# S4: 로컬 WebView 전용. 외부 오리진은 허용하지 않는다(와일드카드 금지).
# dev = vite(localhost:5173), prod = Tauri WebView(tauri://localhost, https://tauri.localhost).
ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "tauri://localhost",
    "https://tauri.localhost",
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    conn = get_connection()
    init_db(conn)
    # S3: reset orphaned 'processing' states left by a previous crash → 'pending'
    cur = conn.execute(
        "UPDATE papers SET summary_status = 'pending' WHERE summary_status = 'processing'"
    )
    n_summary = cur.rowcount
    cur = conn.execute(
        "UPDATE papers SET embed_status = 'pending' WHERE embed_status = 'processing'"
    )
    n_embed = cur.rowcount
    conn.commit()
    conn.close()
    print(
        f"[engine] orphan reset on startup: summary_status {n_summary} row(s), "
        f"embed_status {n_embed} row(s) processing→pending",
        flush=True,
    )
    # A5: warm up the nomic model in the background (download on first run). Tests
    # skip this via TESSERA_SKIP_WARMUP so pytest never downloads weights.
    if os.getenv("TESSERA_SKIP_WARMUP") != "1":
        threading.Thread(target=warmup_model, daemon=True).start()
    yield


app = FastAPI(title="Tesserasera Engine", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,           # 로컬 WebView origin만 (S4)
    allow_credentials=False,
    allow_methods=["*"],                     # GET/POST/PATCH/DELETE/OPTIONS
    allow_headers=["X-Engine-Token", "Content-Type"],
)
app.add_exception_handler(APIError, api_error_handler)

app.include_router(ingest.router)   # must be before papers to avoid /papers/{id} swallowing /papers/ingest
app.include_router(projects.router)
app.include_router(papers.router)
app.include_router(links.router)
app.include_router(search.router)
app.include_router(classification.router)


@app.get("/health")
async def health():
    model_status, _ = get_model_status()
    return {
        "status": "ok",
        "model_status": model_status,          # idle|checking|downloading|loading|ready|error
        "real_model": model_status == "ready",  # true once nomic weights are loaded
        "llm_provider": "cloud",
    }


@app.post("/model/retry", dependencies=[Depends(require_token)])
async def model_retry():
    """Restart model warmup after a failed download (no infinite loop: no-op if
    already progressing or ready)."""
    status, _ = get_model_status()
    if status in ("checking", "downloading", "loading", "ready"):
        return {"model_status": status}
    threading.Thread(target=warmup_model, daemon=True).start()
    return {"model_status": "checking"}
