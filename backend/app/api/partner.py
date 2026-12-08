"""Thinking partner: streams a short reply about the current note and saves it as a margin note.

Response is newline-delimited JSON: {"delta": "..."} pieces, then {"done": true, "margin": {...}},
or {"error": "..."} if the model can't be reached."""

import json
from collections.abc import AsyncIterator

import httpx
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_note
from app.api.health import get_llm
from app.api.search import embed_query
from app.auth import current_user
from app.db import SessionLocal, get_db
from app.llm import LLMProvider
from app.models import Chunk, MarginNote, Note, Notebook, User
from app.prompts import partner
from app.schemas import MarginNoteOut, PartnerRequest
from app.services import search

router = APIRouter(tags=["partner"])

RELATED_LIMIT = 3
RELATED_MIN_SIMILARITY = 0.5


async def related_passages(db: Session, llm: LLMProvider, note, anchor: str) -> list[dict]:
    """Up to three passages from other notes most similar to what the user is working on."""
    query = anchor.strip() or f"{note.title}\n{note.body_md[-1500:]}"
    vec = await embed_query(llm, query)
    if vec is None:
        return []
    out, seen = [], set()
    for cid, score in search.vector_chunks(db, note.owner_id, vec, limit=12, exclude_note_ids={note.id}):
        if score < RELATED_MIN_SIMILARITY or len(out) >= RELATED_LIMIT:
            break
        c = db.get(Chunk, cid)
        if c is None or c.note_id in seen:
            continue
        other = db.get(Note, c.note_id)
        seen.add(c.note_id)
        out.append(
            {
                "note_id": other.id,
                "title": other.title,
                "notebook": db.get(Notebook, other.notebook_id).name,
                "text": c.text[:700],
            }
        )
    return out


def _line(obj: dict) -> bytes:
    return (json.dumps(obj) + "\n").encode()


@router.post("/notes/{note_id}/partner")
async def ask_partner(
    note_id: str,
    body: PartnerRequest,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
    llm: LLMProvider = Depends(get_llm),
):
    note = get_note(db, user, note_id)
    related = await related_passages(db, llm, note, body.anchor_text)
    messages = partner.build_messages(
        note.title, note.body_md, body.anchor_text, [m.body for m in note.margin_notes], related
    )
    sources = [{k: r[k] for k in ("note_id", "title", "notebook")} for r in related]
    model = getattr(llm, "chat_model", "")
    owner_id, nid = user.id, note.id

    async def stream() -> AsyncIterator[bytes]:
        reply = ""
        try:
            async for piece in llm.stream_chat(messages):
                reply += piece
                yield _line({"delta": piece})
        except (httpx.HTTPError, ValueError) as e:
            yield _line({"error": f"The model couldn't be reached ({type(e).__name__}). Is Ollama running?"})
            return
        reply = reply.strip()
        if not reply:
            yield _line({"error": "The model returned an empty reply."})
            return
        # The request's session may already be closed while streaming, so use a fresh one.
        with SessionLocal() as s:
            margin = MarginNote(
                owner_id=owner_id,
                note_id=nid,
                anchor_text=body.anchor_text[:2000],
                body=reply,
                model=model,
                sources_json=json.dumps(sources),
            )
            s.add(margin)
            s.commit()
            s.refresh(margin)
            yield _line(
                {"done": True, "margin": MarginNoteOut.model_validate(margin).model_dump(mode="json")}
            )

    return StreamingResponse(stream(), media_type="application/x-ndjson")
