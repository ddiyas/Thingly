import hashlib

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import ensure_writable, get_note, get_notebook
from app.api.search import get_worker
from app.auth import current_user
from app.db import get_db
from app.models import Insight, MarginNote, Note, Notebook, User
from app.schemas import Backlink, MarginNoteOut, NoteCreate, NoteOut, NoteSummary, NoteUpdate
from app.services import links, search
from app.services.worker import Worker

router = APIRouter(tags=["notes"])


def _hash(body: str) -> str:
    return hashlib.sha256(body.encode()).hexdigest()


def _snippet(body: str, length: int = 140) -> str:
    text = " ".join(body.replace("#", " ").split())
    return text[:length] + ("…" if len(text) > length else "")


def _summary(note: Note) -> NoteSummary:
    return NoteSummary.model_validate(note).model_copy(update={"snippet": _snippet(note.body_md)})


def _out(note: Note) -> NoteOut:
    return NoteOut.model_validate(note).model_copy(update={"read_only": note.notebook.read_only})


@router.get("/notes", response_model=list[NoteSummary])
def list_notes(
    notebook_id: str | None = None,
    q: str | None = Query(default=None, description="Case-insensitive title match"),
    limit: int = Query(default=500, le=2000),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    query = select(Note).where(Note.owner_id == user.id)
    if notebook_id:
        get_notebook(db, user, notebook_id)
        query = query.where(Note.notebook_id == notebook_id)
    if q:
        query = query.where(func.lower(Note.title).contains(q.lower()))
    notes = db.scalars(query.order_by(Note.updated_at.desc()).limit(limit)).all()
    if q:
        # Titles that start with the query first, then the rest (each group keeps recency order).
        notes = sorted(notes, key=lambda n: not n.title.lower().startswith(q.lower()))
    return [_summary(n) for n in notes]


@router.get("/notes/resolve", response_model=NoteSummary)
def resolve_link(
    target: str,
    from_note_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    from_notebook_id = get_note(db, user, from_note_id).notebook_id if from_note_id else None
    note = links.resolve_text(db, user.id, target, from_notebook_id)
    if note is None:
        raise HTTPException(status_code=404, detail="No note with that title")
    return _summary(note)


@router.post("/notes", response_model=NoteOut, status_code=201)
def create_note(
    body: NoteCreate,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
    worker: Worker = Depends(get_worker),
):
    notebook = get_notebook(db, user, body.notebook_id)
    ensure_writable(notebook)
    note = Note(
        owner_id=user.id,
        notebook_id=notebook.id,
        title=body.title.strip() or "Untitled",
        body_md=body.body_md,
        content_hash=_hash(body.body_md),
    )
    db.add(note)
    db.flush()
    links.sync_links(db, note)
    db.commit()
    db.refresh(note)
    worker.enqueue(note.id)
    return _out(note)


@router.get("/notes/{note_id}", response_model=NoteOut)
def read_note(note_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return _out(get_note(db, user, note_id))


@router.patch("/notes/{note_id}", response_model=NoteOut, responses={409: {"model": NoteOut}})
def update_note(
    note_id: str,
    body: NoteUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
    worker: Worker = Depends(get_worker),
):
    note = get_note(db, user, note_id)
    ensure_writable(note.notebook)
    if body.version != note.version:
        # Someone (another tab) saved in between; send back the current note so the client can choose.
        return JSONResponse(status_code=409, content=_out(note).model_dump(mode="json"))
    if body.notebook_id is not None and body.notebook_id != note.notebook_id:
        target = get_notebook(db, user, body.notebook_id)
        ensure_writable(target)
        note.notebook_id = target.id
    if body.title is not None:
        note.title = body.title.strip() or "Untitled"
    if body.body_md is not None and body.body_md != note.body_md:
        note.body_md = body.body_md
        note.content_hash = _hash(body.body_md)
        links.sync_links(db, note)
    note.version += 1
    db.commit()
    db.refresh(note)
    worker.enqueue(note.id)
    return _out(note)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    note = get_note(db, user, note_id)
    ensure_writable(note.notebook)
    search.delete_note_index(db, note.id)
    db.delete(note)
    db.commit()
    return Response(status_code=204)


@router.get("/notes/{note_id}/backlinks", response_model=list[Backlink])
def note_backlinks(note_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    note = get_note(db, user, note_id)
    names = dict(db.execute(select(Notebook.id, Notebook.name).where(Notebook.owner_id == user.id)).all())
    result = [
        Backlink(
            note=_summary(src),
            notebook_name=names.get(src.notebook_id, ""),
            context=links.context_around(src.body_md, link.position),
        )
        for src, link in links.backlinks(db, note)
    ]
    # Connections you accepted from the insight inbox count as links too.
    seen = {b.note.id for b in result}
    accepted = db.scalars(
        select(Insight).where(
            Insight.owner_id == user.id,
            Insight.status == "accepted",
            (Insight.note_a_id == note.id) | (Insight.note_b_id == note.id),
        )
    ).all()
    for ins in accepted:
        other = db.get(Note, ins.note_b_id if ins.note_a_id == note.id else ins.note_a_id)
        if other and other.id not in seen:
            seen.add(other.id)
            result.append(
                Backlink(
                    note=_summary(other),
                    notebook_name=names.get(other.notebook_id, ""),
                    context=ins.title,
                    via="insight",
                )
            )
    return result


@router.get("/notes/{note_id}/margin", response_model=list[MarginNoteOut])
def list_margin(note_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return [MarginNoteOut.of(m) for m in get_note(db, user, note_id).margin_notes]


@router.delete("/margin/{margin_id}", status_code=204)
def delete_margin(margin_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    margin = db.get(MarginNote, margin_id)
    if margin is None or margin.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Not found")
    db.delete(margin)
    db.commit()
    return Response(status_code=204)
