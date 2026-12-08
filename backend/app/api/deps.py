from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import Note, Notebook, User


def get_notebook(db: Session, user: User, notebook_id: str) -> Notebook:
    notebook = db.get(Notebook, notebook_id)
    # Someone else's notebook looks exactly like a missing one.
    if notebook is None or notebook.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Notebook not found")
    return notebook


def get_note(db: Session, user: User, note_id: str) -> Note:
    note = db.get(Note, note_id)
    if note is None or note.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Note not found")
    return note


def ensure_writable(notebook: Notebook) -> None:
    if notebook.read_only:
        raise HTTPException(status_code=403, detail="This notebook is read-only")
