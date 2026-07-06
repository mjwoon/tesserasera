"""GET /papers/{id}/classification — ephemeral top-2 project match, never saved."""
import sqlite3

from fastapi import APIRouter, Depends

from ..auth import require_token
from ..db import get_db
from ..errors import APIError
from ..services.embed import cosine_sim

router = APIRouter(tags=["classification"], dependencies=[Depends(require_token)])


@router.get("/papers/{paper_id}/classification")
async def classify_paper(paper_id: str, conn: sqlite3.Connection = Depends(get_db)):
    paper = conn.execute("SELECT * FROM papers WHERE id = ?", (paper_id,)).fetchone()
    if not paper:
        raise APIError(404, "NOT_FOUND", f"Paper {paper_id!r} not found")

    if paper["embed_status"] != "done":
        return {"ready": False, "classifications": []}

    # Get paper's abstract chunk embedding
    chunk = conn.execute(
        "SELECT embedding FROM chunks WHERE paper_id = ? AND kind = 'abstract' AND embedding IS NOT NULL LIMIT 1",
        (paper_id,),
    ).fetchone()
    if not chunk or not chunk["embedding"]:
        return {"ready": False, "classifications": []}

    paper_emb = chunk["embedding"]

    # Compare against all projects that have embeddings
    project_rows = conn.execute(
        "SELECT id, name, embedding FROM projects WHERE embedding IS NOT NULL"
    ).fetchall()

    if not project_rows:
        return {"ready": True, "classifications": []}

    scored = []
    for pr in project_rows:
        score = cosine_sim(paper_emb, pr["embedding"])
        scored.append({"project_id": pr["id"], "name": pr["name"], "score": round(score, 4)})

    scored.sort(key=lambda x: x["score"], reverse=True)
    top2 = scored[:2]

    classifications = [
        {
            "project_id": item["project_id"],
            "name": item["name"],
            "score": item["score"],
            "recommended": item["score"] >= 0.5,
        }
        for item in top2
    ]
    return {"ready": True, "classifications": classifications}
