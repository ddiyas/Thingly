"""One-time import of notebooks saved in the browser by the original Thingly app.

Each old browser "notebook" was a single document of alternating user and AI blocks. It becomes one
note in an "Imported" notebook: user blocks form the body, AI blocks become margin notes.
Running the import twice does not duplicate anything."""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.search import get_worker
from app.auth import current_user
from app.db import get_db
from app.models import MarginNote, Note, Notebook, User
from app.schemas import BrowserImport, ImportResult
from app.services import links
from app.services.worker import Worker

router = APIRouter(prefix="/import", tags=["import"])

IMPORT_NOTEBOOK = "Imported"


def _ts(ms: int | None) -> datetime:
    return datetime.fromtimestamp(ms / 1000, tz=UTC) if ms else datetime.now(UTC)


@router.post("/browser", response_model=ImportResult)
def import_browser(
    body: BrowserImport,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
    worker: Worker = Depends(get_worker),
):
    if not body.notebooks:
        return ImportResult(notebook_id=None, imported=0, skipped=0)

    notebook = db.scalar(
        select(Notebook).where(
            Notebook.owner_id == user.id, Notebook.source == "browser", Notebook.name == IMPORT_NOTEBOOK
        )
    )
    if notebook is None:
        notebook = Notebook(
            owner_id=user.id,
            name=IMPORT_NOTEBOOK,
            purpose="Pages from the earlier browser-only version of Thingly",
            source="browser",
        )
        db.add(notebook)
        db.flush()

    imported = skipped = 0
    for old in body.notebooks:
        external_id = f"browser:{old.id}"
        if db.scalar(select(Note.id).where(Note.owner_id == user.id, Note.external_id == external_id)):
            skipped += 1
            continue
        user_text = [b.text for b in old.blocks if b.type == "user" and b.text.strip()]
        note = Note(
            owner_id=user.id,
            notebook_id=notebook.id,
            title=old.title.strip() or "Untitled",
            body_md="\n\n".join(user_text),
            external_id=external_id,
            created_at=_ts(old.createdAt),
            updated_at=_ts(old.updatedAt),
        )
        db.add(note)
        db.flush()
        last_user = ""
        for block in old.blocks:
            if block.type == "user":
                last_user = block.text
            elif block.type == "ai" and block.text.strip():
                db.add(
                    MarginNote(
                        owner_id=user.id,
                        note_id=note.id,
                        anchor_text=last_user[-500:],
                        body=block.text.strip(),
                        model="imported",
                    )
                )
        links.sync_links(db, note)
        worker.enqueue(note.id)
        imported += 1

    db.commit()
    return ImportResult(notebook_id=notebook.id, imported=imported, skipped=skipped)
