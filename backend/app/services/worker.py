"""Background work: indexing notes for search, then looking for insights.

Runs as one asyncio task inside the backend process, handling one note at a time (SQLite prefers a
single writer). Saves enqueue notes; a periodic sweep catches anything missed, e.g. notes saved
while the embedding model was unavailable."""

import asyncio
import hashlib
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

import httpx
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session, sessionmaker

from app.llm import LLMProvider
from app.models import Chunk, Note
from app.services import search
from app.services.chunking import chunk

log = logging.getLogger("thingly.worker")
EMBED_BATCH = 16


def index_key(note: Note) -> str:
    return hashlib.sha256(f"{note.title}\n{note.body_md}".encode()).hexdigest()


class Worker:
    def __init__(
        self,
        session_factory: sessionmaker,
        llm_factory: Callable[[], LLMProvider],
        after_index: Callable[["Worker", str], Awaitable[None]] | None = None,
        sweep_seconds: float = 60,
    ):
        self.session_factory = session_factory
        self.llm_factory = llm_factory
        self.after_index = after_index  # e.g. look for insights involving the note
        self.sweep_seconds = sweep_seconds
        self.pending: set[str] = set()
        self.busy = False
        self.embeddings_ok: bool | None = None
        self.last_error: str | None = None
        self.last_run: datetime | None = None
        self._wake: asyncio.Event | None = None
        self._task: asyncio.Task | None = None
        self._lock: asyncio.Lock | None = None

    # --- queueing ---------------------------------------------------------------------------------

    def enqueue(self, note_id: str) -> None:
        self.pending.add(note_id)
        if self._wake is not None:
            self._wake.set()

    def _stale_note_ids(self, db: Session) -> list[str]:
        stale = []
        for note_id, title, body, indexed in db.execute(
            select(Note.id, Note.title, Note.body_md, Note.indexed_hash)
        ).all():
            key = hashlib.sha256(f"{title}\n{body}".encode()).hexdigest()
            if key != indexed:
                stale.append(note_id)
        unembedded = db.scalars(select(Chunk.note_id).where(Chunk.embedding.is_(None)).distinct()).all()
        return list(dict.fromkeys(stale + list(unembedded)))

    # --- work ---------------------------------------------------------------------------------------

    async def index_note(self, note_id: str) -> bool:
        """Bring one note's search index up to date. Returns True if any embedding was computed."""
        llm = self.llm_factory()
        embed_model = getattr(llm, "embed_model", "")
        with self.session_factory() as db:
            note = db.get(Note, note_id)
            if note is None:
                search.delete_note_index(db, note_id)
                db.execute(delete(Chunk).where(Chunk.note_id == note_id))
                db.commit()
                return False
            key = index_key(note)
            if key != note.indexed_hash:
                db.execute(delete(Chunk).where(Chunk.note_id == note.id))
                chunks = [
                    Chunk(owner_id=note.owner_id, note_id=note.id, start=p.start, end=p.end, text=p.text)
                    for p in chunk(note.body_md)
                ]
                db.add_all(chunks)
                db.flush()
                search.replace_fts(db, note, chunks)
                note.indexed_hash = key
                db.commit()
            todo = db.scalars(
                select(Chunk).where(
                    Chunk.note_id == note.id, or_(Chunk.embedding.is_(None), Chunk.embed_model != embed_model)
                )
            ).all()
            if not todo:
                return False
            prefix = search.document_prefix(embed_model)
            try:
                for i in range(0, len(todo), EMBED_BATCH):
                    batch = todo[i : i + EMBED_BATCH]
                    vectors = await llm.embed([f"{prefix}{note.title}\n\n{c.text}" for c in batch])
                    for c, v in zip(batch, vectors, strict=True):
                        c.embedding = search.to_blob(v)
                        c.embed_model = embed_model
                    db.commit()
            except (httpx.HTTPError, KeyError, ValueError) as e:
                db.rollback()
                self.embeddings_ok = False
                self.last_error = f"Embedding failed: {type(e).__name__}: {e}"
                log.warning(self.last_error)
                return False
            self.embeddings_ok = True
            self.last_error = None
            return True

    async def run_pending(self, sweep: bool = True) -> int:
        """Process every queued (and, with sweep, every stale) note now. Returns notes processed."""
        if self._lock is None:
            self._lock = asyncio.Lock()
        async with self._lock:
            self.busy = True
            try:
                if sweep:
                    with self.session_factory() as db:
                        self.pending.update(self._stale_note_ids(db))
                done = 0
                while self.pending:
                    note_id = self.pending.pop()
                    try:
                        await self.index_note(note_id)
                        if self.after_index is not None:
                            await self.after_index(self, note_id)
                    except Exception:  # noqa: BLE001  one bad note must not stop the worker
                        log.exception("Background work failed for note %s", note_id)
                    done += 1
                self.last_run = datetime.now(UTC)
                return done
            finally:
                self.busy = False

    # --- lifecycle ----------------------------------------------------------------------------------

    async def _loop(self) -> None:
        assert self._wake is not None
        await self.run_pending(sweep=True)  # catch up on anything changed while the app was off
        while True:
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=self.sweep_seconds)
                await asyncio.sleep(1.5)  # let a burst of saves settle
                sweep = False
            except TimeoutError:
                sweep = True
            self._wake.clear()
            await self.run_pending(sweep=sweep)

    def start(self) -> None:
        self._wake = asyncio.Event()
        self._lock = asyncio.Lock()
        self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
