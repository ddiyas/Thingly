from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_notebook
from app.auth import current_user
from app.db import get_db
from app.models import Note, Notebook, User
from app.schemas import NotebookCreate, NotebookOut, NotebookUpdate
from app.services import search

router = APIRouter(prefix="/notebooks", tags=["notebooks"])


def _out(notebook: Notebook, count: int) -> NotebookOut:
    return NotebookOut.model_validate(notebook).model_copy(update={"note_count": count})


@router.get("", response_model=list[NotebookOut])
def list_notebooks(db: Session = Depends(get_db), user: User = Depends(current_user)):
    counts = dict(
        db.execute(
            select(Note.notebook_id, func.count()).where(Note.owner_id == user.id).group_by(Note.notebook_id)
        ).all()
    )
    notebooks = db.scalars(
        select(Notebook).where(Notebook.owner_id == user.id).order_by(Notebook.created_at)
    ).all()
    return [_out(nb, counts.get(nb.id, 0)) for nb in notebooks]


@router.post("", response_model=NotebookOut, status_code=201)
def create_notebook(body: NotebookCreate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    notebook = Notebook(owner_id=user.id, name=body.name.strip(), purpose=body.purpose)
    db.add(notebook)
    db.commit()
    return _out(notebook, 0)


@router.patch("/{notebook_id}", response_model=NotebookOut)
def update_notebook(
    notebook_id: str, body: NotebookUpdate, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    notebook = get_notebook(db, user, notebook_id)
    if body.name is not None:
        notebook.name = body.name.strip()
    if body.purpose is not None:
        notebook.purpose = body.purpose
    db.commit()
    count = db.scalar(select(func.count()).where(Note.notebook_id == notebook.id)) or 0
    return _out(notebook, count)


@router.delete("/{notebook_id}", status_code=204)
def delete_notebook(notebook_id: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    notebook = get_notebook(db, user, notebook_id)
    for note_id in db.scalars(select(Note.id).where(Note.notebook_id == notebook.id)):
        search.delete_note_index(db, note_id)
    db.delete(notebook)
    db.commit()
    return Response(status_code=204)
