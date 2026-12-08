import httpx
import numpy as np
from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.health import get_llm
from app.auth import current_user
from app.db import get_db
from app.llm import LLMProvider
from app.models import Chunk, Note, User
from app.schemas import NoteSummary
from app.services import search
from app.services.worker import Worker

router = APIRouter(tags=["search"])


def get_worker(request: Request) -> Worker:
    return request.app.state.worker


class SearchHit(BaseModel):
    note: NoteSummary
    notebook_name: str
    passage: str
    keyword: bool
    meaning: bool


async def embed_query(llm: LLMProvider, q: str) -> np.ndarray | None:
    model = getattr(llm, "embed_model", "")
    try:
        [vec] = await llm.embed([search.query_prefix(model) + q])
    except (httpx.HTTPError, KeyError, ValueError):
        return None  # keyword search still works without the embedding model
    return np.frombuffer(search.to_blob(vec), dtype=np.float32)


@router.get("/search", response_model=list[SearchHit])
async def search_notes(
    q: str = Query(min_length=1, max_length=500),
    limit: int = Query(default=20, le=50),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
    llm: LLMProvider = Depends(get_llm),
):
    vec = await embed_query(llm, q) if len(q.strip()) >= 3 else None
    hits = search.hybrid(db, user.id, q, vec, limit=limit)
    return [
        SearchHit(
            note=NoteSummary.model_validate(h.note),
            notebook_name=h.notebook_name,
            passage=h.passage[:400],
            keyword=h.keyword,
            meaning=h.meaning,
        )
        for h in hits
    ]


class IndexStatus(BaseModel):
    notes: int
    indexed_notes: int
    passages: int
    embedded_passages: int
    busy: bool
    queued: int
    embeddings_ok: bool | None
    last_error: str | None


@router.get("/index/status", response_model=IndexStatus)
def index_status(
    db: Session = Depends(get_db), user: User = Depends(current_user), worker: Worker = Depends(get_worker)
):
    notes = db.scalar(select(func.count()).select_from(Note).where(Note.owner_id == user.id)) or 0
    indexed = (
        db.scalar(
            select(func.count()).select_from(Note).where(Note.owner_id == user.id, Note.indexed_hash != "")
        )
        or 0
    )
    passages = db.scalar(select(func.count()).select_from(Chunk).where(Chunk.owner_id == user.id)) or 0
    embedded = (
        db.scalar(
            select(func.count())
            .select_from(Chunk)
            .where(Chunk.owner_id == user.id, Chunk.embedding.is_not(None))
        )
        or 0
    )
    return IndexStatus(
        notes=notes,
        indexed_notes=indexed,
        passages=passages,
        embedded_passages=embedded,
        busy=worker.busy,
        queued=len(worker.pending),
        embeddings_ok=worker.embeddings_ok,
        last_error=worker.last_error,
    )


@router.post("/index/run")
async def run_index(worker: Worker = Depends(get_worker)) -> dict:
    """Index (and scan for insights) everything that's out of date, now. Waits until finished."""
    return {"processed": await worker.run_pending(sweep=True)}
