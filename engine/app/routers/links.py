import sqlite3
from datetime import datetime, timezone

from fastapi import APIRouter, Depends

from ..auth import require_token
from ..db import get_db
from ..errors import APIError
from ..models import LinkCreate, LinkOut, LinkUpdate

router = APIRouter(tags=["links"], dependencies=[Depends(require_token)])


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@router.post("/papers/{paper_id}/link", response_model=LinkOut, status_code=201)
async def create_link(paper_id: str, body: LinkCreate, conn: sqlite3.Connection = Depends(get_db)):
    if not conn.execute("SELECT id FROM papers WHERE id = ?", (paper_id,)).fetchone():
        raise APIError(404, "NOT_FOUND", f"Paper {paper_id!r} not found")
    if not conn.execute("SELECT id FROM projects WHERE id = ?", (body.project_id,)).fetchone():
        raise APIError(404, "NOT_FOUND", f"Project {body.project_id!r} not found")
    now = _now()
    try:
        conn.execute(
            "INSERT INTO links (paper_id, project_id, rationale, relevance_section, created_at) VALUES (?, ?, ?, ?, ?)",
            (paper_id, body.project_id, body.rationale, body.relevance_section, now),
        )
        conn.commit()
    except Exception as exc:
        if "UNIQUE" in str(exc).upper():
            raise APIError(409, "CONFLICT", "Link already exists", retryable=False)
        raise
    row = conn.execute(
        "SELECT * FROM links WHERE paper_id = ? AND project_id = ?", (paper_id, body.project_id)
    ).fetchone()
    return dict(row)


@router.patch("/links/{link_id}", response_model=LinkOut)
async def update_link(link_id: int, body: LinkUpdate, conn: sqlite3.Connection = Depends(get_db)):
    row = conn.execute("SELECT * FROM links WHERE id = ?", (link_id,)).fetchone()
    if not row:
        raise APIError(404, "NOT_FOUND", f"Link {link_id} not found")
    rationale = body.rationale if body.rationale is not None else row["rationale"]
    relevance_section = body.relevance_section if body.relevance_section is not None else row["relevance_section"]
    conn.execute(
        "UPDATE links SET rationale = ?, relevance_section = ? WHERE id = ?",
        (rationale, relevance_section, link_id),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM links WHERE id = ?", (link_id,)).fetchone()
    return dict(row)


@router.delete("/links/{link_id}", status_code=204)
async def delete_link(link_id: int, conn: sqlite3.Connection = Depends(get_db)):
    row = conn.execute("SELECT id FROM links WHERE id = ?", (link_id,)).fetchone()
    if not row:
        raise APIError(404, "NOT_FOUND", f"Link {link_id} not found")
    conn.execute("DELETE FROM links WHERE id = ?", (link_id,))
    conn.commit()
