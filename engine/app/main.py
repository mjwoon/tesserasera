from contextlib import asynccontextmanager
from fastapi import FastAPI
from .db import get_connection, init_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    conn = get_connection()
    init_db(conn)
    conn.close()
    yield


app = FastAPI(title="Tesserasera Engine", version="0.1.0", lifespan=lifespan)


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "real_model": False,
        "llm_provider": "cloud",
    }
