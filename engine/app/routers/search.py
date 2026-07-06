"""POST /search — hybrid vector+BM25 search."""
import sqlite3

from fastapi import APIRouter, Depends

from ..auth import require_token
from ..db import get_db
from ..models import SearchRequest
from ..services.embed import embed_query
from ..services.search_svc import hybrid_search

router = APIRouter(tags=["search"], dependencies=[Depends(require_token)])


@router.post("/search")
async def search(body: SearchRequest, conn: sqlite3.Connection = Depends(get_db)):
    query_embedding = await embed_query(body.query)
    results = hybrid_search(conn, query_embedding, body.query, limit=body.limit)
    return {"query": body.query, "total": len(results), "results": results}
