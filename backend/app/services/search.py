"""Keyword search (SQLite FTS5) and meaning search (embeddings), combined by reciprocal rank fusion.

Vectors are searched with numpy over the user's chunks. That is fast enough for tens of thousands
of passages; a vector index (sqlite-vec / pgvector) can replace it behind this module later."""

import re
from dataclasses import dataclass

import numpy as np
from sqlalchemy import Connection, select, text
from sqlalchemy.orm import Session

from app.models import Chunk, Note, Notebook

FTS_DDL = (
    "CREATE VIRTUAL TABLE IF NOT EXISTS chunk_fts USING fts5("
    "text, title, chunk_id UNINDEXED, note_id UNINDEXED, owner_id UNINDEXED, tokenize='porter unicode61')"
)


def ensure_schema(conn: Connection) -> None:
    if conn.dialect.name == "sqlite":
        conn.execute(text(FTS_DDL))


# --- Embedding helpers -----------------------------------------------------------------------------


def document_prefix(model: str) -> str:
    # nomic-embed-text was trained with task prefixes; only add them for models that expect them.
    return "search_document: " if "nomic" in model else ""


def query_prefix(model: str) -> str:
    return "search_query: " if "nomic" in model else ""


def to_blob(vector: list[float]) -> bytes:
    v = np.asarray(vector, dtype=np.float32)
    n = np.linalg.norm(v)
    return (v / n if n else v).tobytes()


def from_blob(blob: bytes) -> np.ndarray:
    return np.frombuffer(blob, dtype=np.float32)


# --- Index maintenance -----------------------------------------------------------------------------


def replace_fts(db: Session, note: Note, chunks: list[Chunk]) -> None:
    db.execute(text("DELETE FROM chunk_fts WHERE note_id = :n"), {"n": note.id})
    for c in chunks:
        db.execute(
            text(
                "INSERT INTO chunk_fts(text, title, chunk_id, note_id, owner_id) VALUES (:t, :ti, :c, :n, :o)"
            ),
            {"t": c.text, "ti": note.title, "c": c.id, "n": note.id, "o": note.owner_id},
        )


def delete_note_index(db: Session, note_id: str) -> None:
    db.execute(text("DELETE FROM chunk_fts WHERE note_id = :n"), {"n": note_id})


# --- Queries ----------------------------------------------------------------------------------------


def _fts_query(q: str) -> str | None:
    terms = re.findall(r"\w+", q.lower())
    if not terms:
        return None
    # Every term must appear; the last one may be a prefix (search as you type).
    parts = [f'"{t}"' for t in terms[:-1]] + [f'"{terms[-1]}"*']
    return " ".join(parts)


def keyword_chunks(db: Session, owner_id: str, q: str, limit: int = 50) -> list[str]:
    match = _fts_query(q)
    if match is None:
        return []
    rows = db.execute(
        text(
            "SELECT chunk_id FROM chunk_fts WHERE chunk_fts MATCH :m AND owner_id = :o "
            "ORDER BY bm25(chunk_fts, 1.0, 2.0) LIMIT :l"
        ),
        {"m": match, "o": owner_id, "l": limit},
    ).all()
    return [r[0] for r in rows]


def vector_chunks(
    db: Session,
    owner_id: str,
    query_vec: np.ndarray,
    limit: int = 50,
    exclude_note_ids: set[str] | None = None,
    exclude_notebook_id: str | None = None,
) -> list[tuple[str, float]]:
    """Chunk ids by cosine similarity to query_vec, best first."""
    query = select(Chunk.id, Chunk.embedding).where(Chunk.owner_id == owner_id, Chunk.embedding.is_not(None))
    if exclude_note_ids:
        query = query.where(Chunk.note_id.not_in(exclude_note_ids))
    if exclude_notebook_id:
        query = query.join(Note, Note.id == Chunk.note_id).where(Note.notebook_id != exclude_notebook_id)
    rows = db.execute(query).all()
    if not rows:
        return []
    matrix = np.stack([from_blob(r[1]) for r in rows])
    if matrix.shape[1] != query_vec.shape[0]:
        return []  # index built with another embedding model; it will be rebuilt
    scores = matrix @ query_vec
    order = np.argsort(-scores)[:limit]
    return [(rows[i][0], float(scores[i])) for i in order]


@dataclass
class Hit:
    note: Note
    notebook_name: str
    passage: str
    score: float
    keyword: bool
    meaning: bool


def hybrid(
    db: Session, owner_id: str, q: str, query_vec: np.ndarray | None, limit: int = 20, k: int = 60
) -> list[Hit]:
    """Reciprocal rank fusion of keyword and meaning results, one hit per note."""
    kw = keyword_chunks(db, owner_id, q)
    vec = vector_chunks(db, owner_id, query_vec) if query_vec is not None else []
    # Weak meaning matches are noise (an unrelated note is worse than no result).
    strong = [(cid, s) for cid, s in vec if s >= 0.35]
    vec = strong
    scores: dict[str, float] = {}
    for rank, cid in enumerate(kw):
        scores[cid] = scores.get(cid, 0) + 1 / (k + rank)
    for rank, (cid, _) in enumerate(vec):
        scores[cid] = scores.get(cid, 0) + 1 / (k + rank)
    if not scores:
        return []
    kw_set, vec_set = set(kw), {cid for cid, _ in vec}
    chunks = {c.id: c for c in db.scalars(select(Chunk).where(Chunk.id.in_(scores))).all()}
    best: dict[str, tuple[float, Chunk]] = {}
    for cid, score in scores.items():
        c = chunks.get(cid)
        if c and (c.note_id not in best or score > best[c.note_id][0]):
            best[c.note_id] = (score, c)
    notes = {n.id: n for n in db.scalars(select(Note).where(Note.id.in_(best))).all()}
    names = dict(db.execute(select(Notebook.id, Notebook.name).where(Notebook.owner_id == owner_id)).all())
    hits = [
        Hit(
            note=notes[nid],
            notebook_name=names.get(notes[nid].notebook_id, ""),
            passage=c.text,
            score=score,
            keyword=any(x.note_id == nid and x.id in kw_set for x in chunks.values()),
            meaning=any(x.note_id == nid and x.id in vec_set for x in chunks.values()),
        )
        for nid, (score, c) in best.items()
        if nid in notes
    ]
    return sorted(hits, key=lambda h: -h.score)[:limit]
