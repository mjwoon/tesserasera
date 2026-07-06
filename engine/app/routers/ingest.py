"""arXiv ingest endpoint + summary:regenerate. Background tasks open their own DB connections."""
import json
import sqlite3
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends

from ..auth import require_token
from ..db import get_db, get_connection, DB_PATH
from ..errors import APIError
from ..models import IngestRequest
from ..services import arxiv as arxiv_svc

router = APIRouter(prefix="/papers", tags=["ingest"], dependencies=[Depends(require_token)])


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _paper_to_dict(row) -> dict:
    return {
        "id": row["id"],
        "source_type": row["source_type"],
        "source_url": row["source_url"],
        "pdf_path": row["pdf_path"],
        "title": row["title"],
        "authors": row["authors"],
        "authors_full": row["authors_full"],
        "year": row["year"],
        "abstract": row["abstract"],
        "summary": None,
        "summary_status": row["summary_status"],
        "embed_status": row["embed_status"],
        "embed_source": row["embed_source"],
        "projects": [],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


async def _run_summary(paper_id: str, title: str, abstract: str) -> None:
    """Background: generate summary. Opens and closes its own DB connection."""
    from ..services.llm import generate_summary  # noqa: PLC0415

    conn = get_connection(DB_PATH)
    try:
        conn.execute(
            "UPDATE papers SET summary_status = 'processing' WHERE id = ?", (paper_id,)
        )
        conn.commit()
        summary = await generate_summary(title, abstract)
        summary_json = json.dumps(summary)
        conn.execute(
            "UPDATE papers SET summary = ?, summary_status = 'done', updated_at = ? WHERE id = ?",
            (summary_json, _now(), paper_id),
        )
        conn.commit()
    except Exception:
        conn.execute(
            "UPDATE papers SET summary_status = 'failed', updated_at = ? WHERE id = ?",
            (_now(), paper_id),
        )
        conn.commit()
    finally:
        conn.close()


async def _run_embed(paper_id: str, abstract: str) -> None:
    """Background: embed abstract with document prefix. Opens and closes its own DB connection."""
    from ..services.embed import embed_document  # noqa: PLC0415

    conn = get_connection(DB_PATH)
    try:
        conn.execute(
            "UPDATE papers SET embed_status = 'processing' WHERE id = ?", (paper_id,)
        )
        conn.commit()
        # Amendment #3: explicit "search_document: " prefix applied inside embed_document
        embedding = await embed_document(abstract)
        now = _now()
        existing = conn.execute(
            "SELECT id FROM chunks WHERE paper_id = ? AND kind = 'abstract'", (paper_id,)
        ).fetchone()
        if existing:
            conn.execute(
                "UPDATE chunks SET embedding = ? WHERE id = ?", (embedding, existing["id"])
            )
        else:
            conn.execute(
                "INSERT INTO chunks (paper_id, seq, kind, text, embedding, created_at) VALUES (?, 0, 'abstract', ?, ?, ?)",
                (paper_id, abstract, embedding, now),
            )
        conn.execute(
            "UPDATE papers SET embed_status = 'done', embed_source = 'abstract', updated_at = ? WHERE id = ?",
            (now, paper_id),
        )
        conn.commit()
    except Exception:
        conn.execute(
            "UPDATE papers SET embed_status = 'failed', updated_at = ? WHERE id = ?",
            (_now(), paper_id),
        )
        conn.commit()
    finally:
        conn.close()


@router.post("/ingest")
async def ingest_arxiv(
    body: IngestRequest,
    background_tasks: BackgroundTasks,
    conn: sqlite3.Connection = Depends(get_db),
):
    # Dedup check
    existing = conn.execute("SELECT * FROM papers WHERE id = ?", (body.arxiv_id,)).fetchone()
    if existing:
        return {"paper": _paper_to_dict(existing), "duplicate": True}

    # Fetch from arXiv (raises APIError on failure)
    meta = await arxiv_svc.fetch_arxiv(body.arxiv_id)

    # S3: single transaction — paper + initial abstract chunk
    now = _now()
    try:
        conn.execute(
            """INSERT INTO papers
               (id, source_type, source_url, pdf_path, title, authors, authors_full, year, abstract,
                summary_status, embed_status, embed_source, created_at, updated_at)
               VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'pending', 'pending', NULL, ?, ?)""",
            (
                meta["id"], meta["source_type"], meta["source_url"],
                meta["title"], meta["authors"], meta["authors_full"],
                meta["year"], meta["abstract"], now, now,
            ),
        )
        conn.commit()
    except Exception as exc:
        if "UNIQUE" in str(exc).upper():
            row = conn.execute("SELECT * FROM papers WHERE id = ?", (body.arxiv_id,)).fetchone()
            return {"paper": _paper_to_dict(row), "duplicate": True}
        raise

    row = conn.execute("SELECT * FROM papers WHERE id = ?", (meta["id"],)).fetchone()

    # Schedule background tasks (each opens its own connection per amendment #1)
    if meta.get("abstract"):
        background_tasks.add_task(_run_summary, meta["id"], meta["title"], meta["abstract"])
        background_tasks.add_task(_run_embed, meta["id"], meta["abstract"])

    from fastapi.responses import JSONResponse  # noqa: PLC0415
    return JSONResponse(
        status_code=202,
        content={"paper": _paper_to_dict(row), "duplicate": False},
    )


@router.post("/{paper_id}/summary:regenerate")
async def regenerate_summary(
    paper_id: str,
    background_tasks: BackgroundTasks,
    conn: sqlite3.Connection = Depends(get_db),
):
    row = conn.execute("SELECT * FROM papers WHERE id = ?", (paper_id,)).fetchone()
    if not row:
        raise APIError(404, "NOT_FOUND", f"Paper {paper_id!r} not found")
    if not row["abstract"]:
        raise APIError(422, "VALIDATION_ERROR", "Paper has no abstract to summarize", retryable=False)
    conn.execute(
        "UPDATE papers SET summary_status = 'pending', updated_at = ? WHERE id = ?",
        (_now(), paper_id),
    )
    conn.commit()
    background_tasks.add_task(_run_summary, paper_id, row["title"], row["abstract"])
    from fastapi.responses import JSONResponse  # noqa: PLC0415
    return JSONResponse(status_code=202, content={"summary_status": "processing"})
