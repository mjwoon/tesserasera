"""Hybrid search: cosine (0.6) + BM25 FTS5 (0.4) via Reciprocal Rank Fusion k=60."""
import sqlite3

import numpy as np

RRF_K = 60
VECTOR_WEIGHT = 0.6
BM25_WEIGHT = 0.4


def _cosine_sim(a: bytes, b: bytes) -> float:
    """Dot product of normalized embeddings = cosine similarity."""
    va = np.frombuffer(a, dtype=np.float32)
    vb = np.frombuffer(b, dtype=np.float32)
    return float(np.dot(va, vb))


def _paper_projects(conn: sqlite3.Connection, paper_id: str) -> list[dict]:
    rows = conn.execute(
        "SELECT pr.id, pr.name FROM links l JOIN projects pr ON l.project_id = pr.id WHERE l.paper_id = ?",
        (paper_id,),
    ).fetchall()
    return [{"id": r["id"], "name": r["name"]} for r in rows]


def hybrid_search(conn: sqlite3.Connection, query_embedding: bytes, query_text: str, limit: int = 20) -> list[dict]:
    """
    Hybrid search: cosine similarity (0.6) + BM25 FTS5 (0.4) with RRF k=60.
    Amendment #4: why field uses rank comparison (vector_rank vs bm25_rank).
    """
    # ── Vector branch ────────────────────────────────────────────────────
    chunk_rows = conn.execute(
        """
        SELECT c.paper_id, c.embedding
        FROM chunks c
        JOIN papers p ON c.paper_id = p.id
        WHERE c.embedding IS NOT NULL
          AND p.embed_status = 'done'
        """
    ).fetchall()

    # Max cosine sim per paper across all its chunks
    paper_cos: dict[str, float] = {}
    for row in chunk_rows:
        sim = _cosine_sim(query_embedding, row["embedding"])
        pid = row["paper_id"]
        if pid not in paper_cos or sim > paper_cos[pid]:
            paper_cos[pid] = sim

    sorted_by_cos = sorted(paper_cos.items(), key=lambda x: x[1], reverse=True)
    vector_ranks: dict[str, int] = {pid: rank + 1 for rank, (pid, _) in enumerate(sorted_by_cos)}

    # ── BM25 branch (FTS5 MATCH required for bm25()) ────────────────────
    bm25_ranks: dict[str, int] = {}
    try:
        bm25_rows = conn.execute(
            """
            SELECT c.paper_id, MIN(bm25(chunks_fts)) AS bm25_score
            FROM chunks_fts
            JOIN chunks c ON chunks_fts.rowid = c.id
            WHERE chunks_fts MATCH ?
            GROUP BY c.paper_id
            ORDER BY bm25_score ASC
            """,
            (query_text,),
        ).fetchall()
        for rank, row in enumerate(bm25_rows):
            bm25_ranks[row["paper_id"]] = rank + 1
    except Exception:
        # FTS5 may reject special characters or empty vocab — treat as no BM25 results
        bm25_ranks = {}

    # ── RRF fusion ──────────────────────────────────────────────────────
    all_pids = set(vector_ranks) | set(bm25_ranks)
    if not all_pids:
        return []

    fallback = len(all_pids) + RRF_K + 1
    scores: dict[str, float] = {}
    for pid in all_pids:
        vr = vector_ranks.get(pid, fallback)
        br = bm25_ranks.get(pid, fallback)
        scores[pid] = VECTOR_WEIGHT / (RRF_K + vr) + BM25_WEIGHT / (RRF_K + br)

    ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)[:limit]

    # ── Build response ──────────────────────────────────────────────────
    results = []
    for rank_idx, (pid, score) in enumerate(ranked):
        row = conn.execute("SELECT * FROM papers WHERE id = ?", (pid,)).fetchone()
        if not row:
            continue
        vr = vector_ranks.get(pid, fallback)
        br = bm25_ranks.get(pid, fallback)
        # Amendment #4: rank-based why (lower rank = better)
        if vr < br:
            why = "semantic"
        elif br < vr:
            why = "keyword"
        else:
            why = "both"
        results.append({
            "rank": rank_idx + 1,
            "paper_id": pid,
            "title": row["title"],
            "authors": row["authors"],
            "year": row["year"],
            "projects": _paper_projects(conn, pid),
            "score": round(score, 6),
            "why": why,
        })
    return results
