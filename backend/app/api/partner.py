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
from app.auth import current_user
from app.db import SessionLocal, get_db
from app.llm import LLMProvider
from app.models import MarginNote, User
from app.prompts import partner
from app.schemas import MarginNoteOut, PartnerRequest

router = APIRouter(tags=["partner"])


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
    messages = partner.build_messages(
        note.title, note.body_md, body.anchor_text, [m.body for m in note.margin_notes]
    )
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
                owner_id=owner_id, note_id=nid, anchor_text=body.anchor_text[:2000], body=reply, model=model
            )
            s.add(margin)
            s.commit()
            s.refresh(margin)
            yield _line(
                {"done": True, "margin": MarginNoteOut.model_validate(margin).model_dump(mode="json")}
            )

    return StreamingResponse(stream(), media_type="application/x-ndjson")
