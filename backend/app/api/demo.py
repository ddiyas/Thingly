"""Load (or remove) demo notebooks so the app can be tried with realistic notes."""

import hashlib
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.search import get_worker
from app.auth import current_user
from app.db import get_db
from app.demo.notes import NOTEBOOKS, NOTES
from app.models import Note, Notebook, User
from app.services import links, search
from app.services.worker import Worker

router = APIRouter(prefix="/demo", tags=["demo"])


def load_demo(db: Session, user: User) -> list[Note]:
    existing = {n.lower() for n in db.scalars(select(Notebook.name).where(Notebook.owner_id == user.id))}
    now = datetime.now(UTC)
    notebooks = {}
    for i, (name, purpose) in enumerate(NOTEBOOKS):
        label = name if name.lower() not in existing else f"{name} (demo)"
        nb = Notebook(
            owner_id=user.id,
            name=label,
            purpose=purpose,
            source="demo",
            created_at=now + timedelta(seconds=i),
        )
        db.add(nb)
        notebooks[name] = nb
    db.flush()
    notes = []
    for notebook, title, days_ago, body in NOTES:
        when = now - timedelta(days=days_ago, hours=(hash(title) % 9))
        note = Note(
            owner_id=user.id,
            notebook_id=notebooks[notebook].id,
            title=title,
            body_md=body,
            content_hash=hashlib.sha256(body.encode()).hexdigest(),
            created_at=when,
            updated_at=when,
        )
        db.add(note)
        notes.append(note)
    db.flush()
    for note in notes:
        links.sync_links(db, note)
    db.commit()
    return notes


@router.post("/load")
def load(
    db: Session = Depends(get_db), user: User = Depends(current_user), worker: Worker = Depends(get_worker)
) -> dict:
    notes = load_demo(db, user)
    for note in notes:
        worker.enqueue(note.id)
    return {"notes": len(notes), "notebooks": len(NOTEBOOKS)}


@router.delete("")
def remove(db: Session = Depends(get_db), user: User = Depends(current_user)) -> dict:
    demo = db.scalars(select(Notebook).where(Notebook.owner_id == user.id, Notebook.source == "demo")).all()
    for nb in demo:
        for note_id in db.scalars(select(Note.id).where(Note.notebook_id == nb.id)):
            search.delete_note_index(db, note_id)
        db.delete(nb)
    db.commit()
    return {"removed_notebooks": len(demo)}


@router.get("")
def status(db: Session = Depends(get_db), user: User = Depends(current_user)) -> dict:
    n = db.scalar(
        select(func.count())
        .select_from(Notebook)
        .where(Notebook.owner_id == user.id, Notebook.source == "demo")
    )
    return {"loaded": bool(n)}
