import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, Query

from ..auth import require_token
from ..db import get_db, get_connection, DB_PATH
from ..errors import APIError
from ..models import ProjectCreate, ProjectOut, ProjectUpdate, ProjectDetailOut, RelatedCandidate

router = APIRouter(prefix="/projects", tags=["projects"], dependencies=[Depends(require_token)])


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _paper_projects(conn: sqlite3.Connection, paper_id: str) -> list[dict]:
    rows = conn.execute(
        "SELECT pr.id, pr.name FROM links l JOIN projects pr ON l.project_id = pr.id WHERE l.paper_id = ?",
        (paper_id,),
    ).fetchall()
    return [{"id": r["id"], "name": r["name"]} for r in rows]


def _project_count(conn: sqlite3.Connection, project_id: str) -> int:
    row = conn.execute("SELECT COUNT(*) FROM links WHERE project_id = ?", (project_id,)).fetchone()
    return row[0] if row else 0


def _row_to_project(row, count: int = 0) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "color": row["color"],
        "count": count,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


async def _run_project_embed(project_id: str, text: str) -> None:
    """Background: embed project name+description. Opens its own DB connection."""
    from ..services.embed import embed_document  # noqa: PLC0415

    conn = get_connection(DB_PATH)
    try:
        embedding = await embed_document(text)
        conn.execute(
            "UPDATE projects SET embedding = ?, updated_at = ? WHERE id = ?",
            (embedding, _now(), project_id),
        )
        conn.commit()
    except Exception:
        pass  # Embedding failure doesn't break the project
    finally:
        conn.close()


@router.get("", response_model=list[ProjectOut])
async def list_projects(conn: sqlite3.Connection = Depends(get_db)):
    rows = conn.execute("SELECT * FROM projects ORDER BY created_at DESC").fetchall()
    result = []
    for row in rows:
        count = _project_count(conn, row["id"])
        result.append(_row_to_project(row, count))
    return result


@router.post("", response_model=ProjectOut, status_code=201)
async def create_project(
    body: ProjectCreate,
    background_tasks: BackgroundTasks,
    conn: sqlite3.Connection = Depends(get_db),
):
    now = _now()
    pid = str(uuid.uuid4())
    conn.execute(
        "INSERT INTO projects (id, name, description, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        (pid, body.name, body.description, body.color, now, now),
    )
    conn.commit()
    # Embed project for classification/related (background, fresh connection)
    embed_text = f"{body.name} {body.description or ''}".strip()
    background_tasks.add_task(_run_project_embed, pid, embed_text)
    row = conn.execute("SELECT * FROM projects WHERE id = ?", (pid,)).fetchone()
    return _row_to_project(row, 0)


@router.get("/{project_id}", response_model=ProjectDetailOut)
async def get_project(project_id: str, conn: sqlite3.Connection = Depends(get_db)):
    row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not row:
        raise APIError(404, "NOT_FOUND", f"Project {project_id!r} not found")
    count = _project_count(conn, project_id)
    project = _row_to_project(row, count)

    link_rows = conn.execute(
        """
        SELECT p.id, p.source_type, p.title, p.authors, p.year,
               p.summary_status, p.embed_status, p.created_at,
               l.id as link_id, l.rationale, l.relevance_section
        FROM links l
        JOIN papers p ON l.paper_id = p.id
        WHERE l.project_id = ?
        ORDER BY l.created_at DESC
        """,
        (project_id,),
    ).fetchall()

    papers = []
    for lr in link_rows:
        paper_projs = _paper_projects(conn, lr["id"])
        papers.append({
            "id": lr["id"],
            "source_type": lr["source_type"],
            "title": lr["title"],
            "authors": lr["authors"],
            "year": lr["year"],
            "projects": paper_projs,
            "summary_status": lr["summary_status"],
            "embed_status": lr["embed_status"],
            "created_at": lr["created_at"],
            "link": {
                "id": lr["link_id"],
                "rationale": lr["rationale"],
                "relevance_section": lr["relevance_section"],
            },
        })

    return {"project": project, "recommendations": [], "papers": papers}


@router.patch("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: str,
    body: ProjectUpdate,
    background_tasks: BackgroundTasks,
    conn: sqlite3.Connection = Depends(get_db),
):
    row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not row:
        raise APIError(404, "NOT_FOUND", f"Project {project_id!r} not found")
    now = _now()
    name = body.name if body.name is not None else row["name"]
    description = body.description if body.description is not None else row["description"]
    color = body.color if body.color is not None else row["color"]
    conn.execute(
        "UPDATE projects SET name = ?, description = ?, color = ?, updated_at = ? WHERE id = ?",
        (name, description, color, now, project_id),
    )
    conn.commit()
    # Re-embed on name/description change
    if body.name is not None or body.description is not None:
        embed_text = f"{name} {description or ''}".strip()
        background_tasks.add_task(_run_project_embed, project_id, embed_text)
    row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    count = _project_count(conn, project_id)
    return _row_to_project(row, count)


@router.delete("/{project_id}", status_code=204)
async def delete_project(project_id: str, conn: sqlite3.Connection = Depends(get_db)):
    row = conn.execute("SELECT id FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not row:
        raise APIError(404, "NOT_FOUND", f"Project {project_id!r} not found")
    conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
    conn.commit()


@router.get("/{project_id}/related")
async def get_related(
    project_id: str,
    limit: int = Query(default=10, ge=1, le=50),
    conn: sqlite3.Connection = Depends(get_db),
):
    """Return unlinked papers most similar to this project by cosine similarity."""
    proj = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj:
        raise APIError(404, "NOT_FOUND", f"Project {project_id!r} not found")

    if not proj["embedding"]:
        return {"candidates": []}

    from ..services.embed import cosine_sim  # noqa: PLC0415

    proj_emb = proj["embedding"]

    # Papers NOT linked to this project that have an abstract embedding
    candidate_rows = conn.execute(
        """
        SELECT DISTINCT p.id, p.title, p.authors, p.year, c.embedding
        FROM papers p
        JOIN chunks c ON c.paper_id = p.id
        WHERE c.kind = 'abstract'
          AND c.embedding IS NOT NULL
          AND p.embed_status = 'done'
          AND p.id NOT IN (SELECT paper_id FROM links WHERE project_id = ?)
        """,
        (project_id,),
    ).fetchall()

    if not candidate_rows:
        return {"candidates": []}

    scored = []
    for row in candidate_rows:
        sim = cosine_sim(proj_emb, row["embedding"])
        scored.append({
            "paper_id": row["id"],
            "title": row["title"],
            "authors": row["authors"],
            "year": row["year"],
            "sim": round(sim, 4),
        })

    scored.sort(key=lambda x: x["sim"], reverse=True)
    return {"candidates": scored[:limit]}
