"""Insight engine: find candidate pairs of passages across notebooks by meaning, ask the model to
judge each pair, keep only judgments whose quotes really appear in both notes."""

import json
import logging
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING

import httpx
import numpy as np
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.llm import LLMProvider
from app.models import Chunk, Insight, InsightEvidence, Note, Notebook, NoteLink, PairCheck
from app.prompts import insight as prompt
from app.services import search

if TYPE_CHECKING:
    from app.services.worker import Worker

log = logging.getLogger("thingly.insights")
CONTEXT_CHARS = 1400
MIN_BODY_CHARS = 80


@dataclass
class Candidate:
    other_note_id: str
    similarity: float
    mine: Chunk
    theirs: Chunk


def pair_key(a: str, b: str) -> str:
    return ":".join(sorted((a, b)))


def find_candidates(db: Session, note: Note, limit: int, min_similarity: float) -> list[Candidate]:
    """Best-matching passage pairs between this note and notes in OTHER notebooks."""
    mine = db.scalars(select(Chunk).where(Chunk.note_id == note.id, Chunk.embedding.is_not(None))).all()
    best: dict[str, tuple[float, Chunk, str]] = {}
    for c in mine:
        vec = search.from_blob(c.embedding)
        for cid, score in search.vector_chunks(
            db, note.owner_id, vec, limit=8, exclude_note_ids={note.id}, exclude_notebook_id=note.notebook_id
        ):
            if score < min_similarity:
                break
            other = db.get(Chunk, cid)
            if other and (other.note_id not in best or score > best[other.note_id][0]):
                best[other.note_id] = (score, c, cid)
    ranked = sorted(best.items(), key=lambda kv: -kv[1][0])[:limit]
    return [Candidate(nid, s, c, db.get(Chunk, cid)) for nid, (s, c, cid) in ranked]


def _already_handled(db: Session, note: Note, other: Note, versions: str) -> bool:
    key = pair_key(note.id, other.id)
    check = db.scalar(select(PairCheck).where(PairCheck.owner_id == note.owner_id, PairCheck.pair_key == key))
    if check and check.versions_key == versions:
        return True  # judged before and neither note changed
    decided = db.scalar(
        select(Insight.id).where(
            Insight.owner_id == note.owner_id,
            or_(
                (Insight.note_a_id == note.id) & (Insight.note_b_id == other.id),
                (Insight.note_a_id == other.id) & (Insight.note_b_id == note.id),
            ),
            Insight.status.in_(("new", "accepted", "rejected")),
        )
    )
    if decided:
        return True  # already suggested, kept, or explicitly not wanted
    # Already linked by hand: they know about this connection.
    for src, dst in ((note, other), (other, note)):
        if db.scalar(
            select(NoteLink.id).where(
                NoteLink.src_note_id == src.id, NoteLink.target_key == dst.title.lower()
            )
        ):
            return True
    return False


def _context(body: str, c: Chunk) -> str:
    """The matched passage plus surrounding text, up to CONTEXT_CHARS."""
    pad = max(0, (CONTEXT_CHARS - (c.end - c.start)) // 2)
    start, end = max(0, c.start - pad), min(len(body), c.end + pad)
    return ("…" if start else "") + body[start:end].strip() + ("…" if end < len(body) else "")


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[“”\"'‘’*_`]", "", s)).strip().lower()


def verify_quote(quote: str, body: str) -> str | None:
    """Return the quote as it appears in body, or None if the model made it up."""
    q = _norm(quote).strip(" .…")
    if len(q) < 8:
        return None
    if q in _norm(body):
        return quote.strip().strip("…").strip()
    return None


def _record(db: Session, note: Note, other: Note, versions: str, found: bool) -> None:
    key = pair_key(note.id, other.id)
    check = db.scalar(select(PairCheck).where(PairCheck.owner_id == note.owner_id, PairCheck.pair_key == key))
    if check is None:
        check = PairCheck(owner_id=note.owner_id, pair_key=key)
        db.add(check)
    check.versions_key = versions
    check.found_insight = found
    check.checked_at = datetime.now(UTC)


async def judge_pair(llm: LLMProvider, a: dict, b: dict) -> dict | None:
    try:
        raw = await llm.chat_json(prompt.build_messages(a, b), prompt.SCHEMA)
    except (httpx.HTTPError, ValueError, KeyError) as e:
        log.warning("Insight judge failed: %s", e)
        return None
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError:
            return None
    return raw if isinstance(raw, dict) else None


async def scan_note(db: Session, llm: LLMProvider, note_id: str) -> list[Insight]:
    settings = get_settings()
    note = db.get(Note, note_id)
    if note is None or len(note.body_md.strip()) < MIN_BODY_CHARS:
        return []
    names = dict(
        db.execute(select(Notebook.id, Notebook.name).where(Notebook.owner_id == note.owner_id)).all()
    )
    found: list[Insight] = []
    for cand in find_candidates(
        db, note, settings.insight_candidates_per_note, settings.insight_min_similarity
    ):
        other = db.get(Note, cand.other_note_id)
        if other is None or len(other.body_md.strip()) < MIN_BODY_CHARS:
            continue
        a, b = sorted((note, other), key=lambda n: n.id)
        versions = f"{a.content_hash}:{b.content_hash}"
        if _already_handled(db, note, other, versions):
            continue
        mine = {
            "notebook": names.get(note.notebook_id, ""),
            "title": note.title,
            "text": _context(note.body_md, cand.mine),
        }
        theirs = {
            "notebook": names.get(other.notebook_id, ""),
            "title": other.title,
            "text": _context(other.body_md, cand.theirs),
        }
        verdict = await judge_pair(llm, mine, theirs)
        if verdict is None:
            continue  # model unavailable or unusable reply: try again on a later pass
        quote_a = verify_quote(str(verdict.get("quote_a", "")), note.body_md)
        quote_b = verify_quote(str(verdict.get("quote_b", "")), other.body_md)
        confidence = float(verdict.get("confidence") or 0)
        kind = verdict.get("kind") if verdict.get("kind") in prompt.KINDS else "connection"
        ok = bool(verdict.get("related")) and quote_a and quote_b and confidence >= 0.5
        if ok:
            insight = Insight(
                owner_id=note.owner_id,
                note_a_id=note.id,
                note_b_id=other.id,
                kind=kind,
                title=str(verdict.get("title", "")).strip()[:300] or "A possible connection",
                explanation=str(verdict.get("explanation", "")).strip(),
                question=str(verdict.get("question", "")).strip(),
                confidence=min(max(confidence, 0.0), 1.0),
                similarity=cand.similarity,
                model=getattr(llm, "chat_model", ""),
                prompt_version=prompt.VERSION,
                evidence=[
                    InsightEvidence(note_id=note.id, quote=quote_a),
                    InsightEvidence(note_id=other.id, quote=quote_b),
                ],
            )
            db.add(insight)
            found.append(insight)
        _record(db, note, other, versions, bool(ok))
        db.commit()
    return found


async def scan_after_index(worker: "Worker", note_id: str) -> None:
    with worker.session_factory() as db:
        await scan_note(db, worker.llm_factory(), note_id)


def similarity_vector(db: Session, note_id: str) -> np.ndarray | None:
    """Mean embedding of a note (for 'related notes' when there is no specific passage)."""
    blobs = db.scalars(
        select(Chunk.embedding).where(Chunk.note_id == note_id, Chunk.embedding.is_not(None))
    ).all()
    if not blobs:
        return None
    v = np.mean([search.from_blob(b) for b in blobs], axis=0)
    n = np.linalg.norm(v)
    return v / n if n else v
