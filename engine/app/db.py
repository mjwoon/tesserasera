import sqlite3
from pathlib import Path

DB_PATH = Path.home() / ".tesserasera" / "tesserasera.db"

# DDL from 데이터모델.md §3 — 목표 스키마 그대로.
# FTS body 청크 제외: chunks_fts 트리거는 kind IN ('abstract','first_chunk') 만 동기화.
_DDL = """
CREATE TABLE IF NOT EXISTS papers (
  id             TEXT PRIMARY KEY,
  source_type    TEXT NOT NULL,
  source_url     TEXT,
  pdf_path       TEXT,
  title          TEXT NOT NULL,
  authors        TEXT NOT NULL,
  authors_full   TEXT,
  year           INTEGER,
  abstract       TEXT,
  summary        TEXT,
  summary_status TEXT NOT NULL DEFAULT 'pending',
  embed_status   TEXT NOT NULL DEFAULT 'pending',
  embed_source   TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chunks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  paper_id   TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  seq        INTEGER NOT NULL DEFAULT 0,
  kind       TEXT NOT NULL,
  text       TEXT NOT NULL,
  embedding  BLOB,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chunks_paper ON chunks(paper_id);

CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
  text,
  content='chunks',
  content_rowid='id'
);

CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  color       TEXT,
  embedding   BLOB,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS links (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  paper_id          TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
  project_id        TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  rationale         TEXT,
  relevance_section TEXT,
  created_at        TEXT NOT NULL,
  UNIQUE(paper_id, project_id)
);

CREATE INDEX IF NOT EXISTS idx_links_project ON links(project_id);

CREATE TABLE IF NOT EXISTS translations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  paper_id    TEXT REFERENCES papers(id) ON DELETE CASCADE,
  span_hash   TEXT NOT NULL,
  target_lang TEXT NOT NULL DEFAULT 'ko',
  source_text TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  UNIQUE(paper_id, span_hash, target_lang)
);
"""

# FTS5 외부 콘텐츠 테이블 동기화 트리거.
# kind='body' 청크는 FTS에 포함하지 않음 (데이터모델 §7-3, 벤치마크 하이브리드 보존).
_TRIGGERS = """
CREATE TRIGGER IF NOT EXISTS chunks_fts_insert
  AFTER INSERT ON chunks
  WHEN NEW.kind IN ('abstract', 'first_chunk')
BEGIN
  INSERT INTO chunks_fts(rowid, text) VALUES (NEW.id, NEW.text);
END;

CREATE TRIGGER IF NOT EXISTS chunks_fts_delete
  AFTER DELETE ON chunks
  WHEN OLD.kind IN ('abstract', 'first_chunk')
BEGIN
  INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES ('delete', OLD.id, OLD.text);
END;

CREATE TRIGGER IF NOT EXISTS chunks_fts_update_old
  AFTER UPDATE ON chunks
  WHEN OLD.kind IN ('abstract', 'first_chunk')
BEGIN
  INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES ('delete', OLD.id, OLD.text);
END;

CREATE TRIGGER IF NOT EXISTS chunks_fts_update_new
  AFTER UPDATE ON chunks
  WHEN NEW.kind IN ('abstract', 'first_chunk')
BEGIN
  INSERT INTO chunks_fts(rowid, text) VALUES (NEW.id, NEW.text);
END;
"""


def get_connection(path: Path = DB_PATH) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


from typing import AsyncGenerator  # noqa: E402


async def get_db(path: Path = DB_PATH) -> AsyncGenerator[sqlite3.Connection, None]:
    conn = get_connection(path)
    try:
        yield conn
    finally:
        conn.close()


def init_db(conn: sqlite3.Connection) -> None:
    conn.executescript(_DDL)
    conn.executescript(_TRIGGERS)
