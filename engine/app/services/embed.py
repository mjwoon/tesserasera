"""nomic-embed-text-v1.5 singleton. Lazy-loaded, thread-safe via asyncio.Lock."""
import asyncio
import os
import threading
from pathlib import Path

import numpy as np

_lock = asyncio.Lock()
_load_lock = threading.Lock()   # guards the blocking load/download (warmup + first embed)
_model = None

MODEL_NAME = "nomic-ai/nomic-embed-text-v1.5"
DOC_PREFIX = "search_document: "
QUERY_PREFIX = "search_query: "

# ── Model warmup status (A5) ────────────────────────────────────────────────
# idle → checking → (downloading | loading) → ready | error
_status_lock = threading.Lock()
_model_status = "idle"
_model_error = None


def get_model_status() -> tuple[str, str | None]:
    with _status_lock:
        return _model_status, _model_error


def _set_status(status: str, error: str | None = None) -> None:
    global _model_status, _model_error
    with _status_lock:
        _model_status = status
        _model_error = error


def _hf_cache_dir() -> Path:
    """HF hub cache root, honoring HF_HOME / HF_HUB_CACHE."""
    if os.getenv("HF_HUB_CACHE"):
        return Path(os.environ["HF_HUB_CACHE"])
    home = os.getenv("HF_HOME")
    base = Path(home) if home else Path.home() / ".cache" / "huggingface"
    return base / "hub"


def _is_cached() -> bool:
    """True if nomic weights already exist locally (skip download)."""
    model_dir = _hf_cache_dir() / "models--nomic-ai--nomic-embed-text-v1.5"
    snapshots = model_dir / "snapshots"
    return snapshots.is_dir() and any(snapshots.glob("*/*"))


def _load_model():
    global _model
    with _load_lock:
        if _model is None:
            from sentence_transformers import SentenceTransformer  # noqa: PLC0415
            _model = SentenceTransformer(MODEL_NAME, trust_remote_code=True)
    return _model


def warmup_model() -> None:
    """Eagerly load (downloading first if needed) the nomic model, reporting
    status for the frontend splash (A5). Runs in a background thread at startup."""
    _set_status("checking")
    try:
        _set_status("loading" if _is_cached() else "downloading")
        _load_model()
        _set_status("ready")
    except Exception as exc:  # network/download/load failure → error + retry path
        _set_status("error", str(exc)[:200])


async def embed_texts(texts: list[str]) -> list[bytes]:
    """Embed a list of texts. Returns list of float32 BLOB bytes."""
    loop = asyncio.get_event_loop()
    async with _lock:
        model = await loop.run_in_executor(None, _load_model)
        embeddings = await loop.run_in_executor(None, lambda: model.encode(texts, normalize_embeddings=True))
    return [np.array(e, dtype=np.float32).tobytes() for e in embeddings]


async def embed_query(query: str) -> bytes:
    """Embed a search query with the query prefix."""
    results = await embed_texts([f"{QUERY_PREFIX}{query}"])
    return results[0]


async def embed_document(text: str) -> bytes:
    """Embed a document chunk with the document prefix."""
    results = await embed_texts([f"{DOC_PREFIX}{text}"])
    return results[0]


def cosine_sim(a: bytes, b: bytes) -> float:
    """Cosine similarity between two float32 BLOB embeddings (already normalized → dot product)."""
    va = np.frombuffer(a, dtype=np.float32)
    vb = np.frombuffer(b, dtype=np.float32)
    return float(np.dot(va, vb))
