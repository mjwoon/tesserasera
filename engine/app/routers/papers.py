import json
import sqlite3
from typing import Optional

from fastapi import APIRouter, Depends, Query

from ..auth import require_token
from ..db import get_db
from ..errors import APIError
from ..models import PaperListItem, PaperDetail, SummaryOut, ProjectRef

router = APIRouter(prefix="/papers", tags=["papers"], dependencies=[Depends(require_token)])


def _paper_projects(conn: sqlite3.Connection, paper_id: str) -> list[dict]:
    rows = conn.execute(
        "SELECT pr.id, pr.name FROM links l JOIN projects pr ON l.project_id = pr.id WHERE l.paper_id = ?",
        (paper_id,),
    ).fetchall()
    return [{"id": r["id"], "name": r["name"]} for r in rows]


def _parse_summary(raw: Optional[str]) -> Optional[dict]:
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return None


@router.get("", response_model=list[PaperListItem])
async def list_papers(
    project_id: Optional[str] = Query(default=None),
    sort: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    conn: sqlite3.Connection = Depends(get_db),
):
    filters = ["1=1"]
    params: list = []

    if project_id:
        filters.append("EXISTS (SELECT 1 FROM links l WHERE l.paper_id = p.id AND l.project_id = ?)")
        params.append(project_id)
    if q:
        filters.append("LOWER(p.title) LIKE LOWER(?)")
        params.append(f"%{q}%")

    where = " AND ".join(filters)
    order = "p.title ASC" if sort == "title" else "p.created_at DESC"
    rows = conn.execute(f"SELECT * FROM papers p WHERE {where} ORDER BY {order}", params).fetchall()

    result = []
    for row in rows:
        projs = _paper_projects(conn, row["id"])
        result.append({
            "id": row["id"],
            "source_type": row["source_type"],
            "title": row["title"],
            "authors": row["authors"],
            "year": row["year"],
            "projects": projs,
            "summary_status": row["summary_status"],
            "embed_status": row["embed_status"],
            "created_at": row["created_at"],
        })
    return result


@router.get("/{paper_id}", response_model=PaperDetail)
async def get_paper(paper_id: str, conn: sqlite3.Connection = Depends(get_db)):
    row = conn.execute("SELECT * FROM papers WHERE id = ?", (paper_id,)).fetchone()
    if not row:
        raise APIError(404, "NOT_FOUND", f"Paper {paper_id!r} not found")
    projs = _paper_projects(conn, paper_id)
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
        "summary": _parse_summary(row["summary"]),
        "summary_status": row["summary_status"],
        "embed_status": row["embed_status"],
        "embed_source": row["embed_source"],
        "projects": projs,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


@router.delete("/{paper_id}", status_code=204)
async def delete_paper(paper_id: str, conn: sqlite3.Connection = Depends(get_db)):
    row = conn.execute("SELECT id FROM papers WHERE id = ?", (paper_id,)).fetchone()
    if not row:
        raise APIError(404, "NOT_FOUND", f"Paper {paper_id!r} not found")
    conn.execute("DELETE FROM papers WHERE id = ?", (paper_id,))
    conn.commit()
