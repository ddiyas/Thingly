"""Connect a Notion integration and import chosen pages into a read-only "Notion" notebook."""

import hashlib
from datetime import UTC, datetime

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.search import get_worker
from app.auth import current_user
from app.db import get_db
from app.models import Note, Notebook, Setting, User
from app.services import links
from app.services.notion import NotionClient, NotionError, page_title
from app.services.worker import Worker

router = APIRouter(prefix="/notion", tags=["notion"])

TOKEN_KEY = "notion_token"
WORKSPACE_KEY = "notion_workspace"
NOTEBOOK_NAME = "Notion"


def get_notion_transport() -> httpx.AsyncBaseTransport | None:
    return None  # tests replace this with a mock transport


def _setting(db: Session, user: User, key: str) -> Setting | None:
    return db.scalar(select(Setting).where(Setting.owner_id == user.id, Setting.key == key))


def _set(db: Session, user: User, key: str, value: str) -> None:
    s = _setting(db, user, key) or Setting(owner_id=user.id, key=key)
    s.value = value
    db.add(s)


def _client(db: Session, user: User, transport) -> NotionClient:
    token = _setting(db, user, TOKEN_KEY)
    if token is None or not token.value:
        raise HTTPException(status_code=400, detail="Connect Notion first.")
    return NotionClient(token.value, transport)


def _ext(page_id: str) -> str:
    return f"notion:{page_id}"


class Status(BaseModel):
    connected: bool
    workspace: str = ""
    imported_pages: int = 0
    notebook_id: str | None = None


def _notebook(db: Session, user: User) -> Notebook | None:
    return db.scalar(select(Notebook).where(Notebook.owner_id == user.id, Notebook.source == "notion"))


@router.get("/status", response_model=Status)
def status(db: Session = Depends(get_db), user: User = Depends(current_user)):
    token = _setting(db, user, TOKEN_KEY)
    ws = _setting(db, user, WORKSPACE_KEY)
    nb = _notebook(db, user)
    count = len(nb.notes) if nb else 0
    return Status(
        connected=bool(token and token.value),
        workspace=ws.value if ws else "",
        imported_pages=count,
        notebook_id=nb.id if nb else None,
    )


class Connect(BaseModel):
    token: str = Field(min_length=10)


@router.post("/connect", response_model=Status)
async def connect(
    body: Connect,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
    transport=Depends(get_notion_transport),
):
    try:
        me = await NotionClient(body.token.strip(), transport).me()
    except NotionError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"Couldn't reach Notion ({type(e).__name__}).") from e
    _set(db, user, TOKEN_KEY, body.token.strip())
    workspace = (me.get("bot") or {}).get("workspace_name") or me.get("name") or "Notion"
    _set(db, user, WORKSPACE_KEY, workspace)
    db.commit()
    return status(db, user)


@router.delete("/connect", response_model=Status)
def disconnect(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Forget the token. Imported pages stay (read-only) until the notebook is deleted."""
    for key in (TOKEN_KEY, WORKSPACE_KEY):
        s = _setting(db, user, key)
        if s:
            db.delete(s)
    db.commit()
    return status(db, user)


class NotionPage(BaseModel):
    id: str
    title: str
    url: str
    last_edited: str
    imported: bool


@router.get("/pages", response_model=list[NotionPage])
async def pages(
    q: str = "",
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
    transport=Depends(get_notion_transport),
):
    client = _client(db, user, transport)
    try:
        found = await client.search_pages(q)
    except (NotionError, httpx.HTTPError) as e:
        raise HTTPException(status_code=502, detail=str(e) or "Couldn't reach Notion.") from e
    imported = set(
        db.scalars(
            select(Note.external_id).where(Note.owner_id == user.id, Note.external_id.like("notion:%"))
        )
    )
    return [NotionPage(**p, imported=_ext(p["id"]) in imported) for p in found]


class ImportRequest(BaseModel):
    page_ids: list[str] = Field(min_length=1, max_length=300)


class ImportResult(BaseModel):
    notebook_id: str
    added: int
    updated: int
    unchanged: int
    failed: list[str]


async def _import(
    db: Session, user: User, client: NotionClient, page_ids: list[str], worker: Worker
) -> ImportResult:
    nb = _notebook(db, user)
    if nb is None:
        nb = Notebook(
            owner_id=user.id,
            name=NOTEBOOK_NAME,
            purpose="Pages imported from Notion (read-only)",
            source="notion",
            read_only=True,
        )
        db.add(nb)
        db.flush()
    added = updated = unchanged = 0
    failed: list[str] = []
    for page_id in page_ids:
        try:
            meta = await client.page(page_id)
            body = await client.page_markdown(page_id)
        except (NotionError, httpx.HTTPError):
            failed.append(page_id)
            continue
        title = page_title(meta) if meta else "Untitled"
        note = db.scalar(select(Note).where(Note.owner_id == user.id, Note.external_id == _ext(page_id)))
        content_hash = hashlib.sha256(body.encode()).hexdigest()
        if note is None:
            note = Note(
                owner_id=user.id,
                notebook_id=nb.id,
                title=title,
                body_md=body,
                external_id=_ext(page_id),
                content_hash=content_hash,
            )
            db.add(note)
            added += 1
        elif note.body_md != body or note.title != title:
            note.title, note.body_md, note.content_hash = title, body, content_hash
            note.version += 1
            note.updated_at = datetime.now(UTC)
            updated += 1
        else:
            unchanged += 1
            continue
        db.flush()
        links.sync_links(db, note)
        db.commit()
        worker.enqueue(note.id)
    db.commit()
    return ImportResult(notebook_id=nb.id, added=added, updated=updated, unchanged=unchanged, failed=failed)


@router.post("/import", response_model=ImportResult)
async def import_pages(
    body: ImportRequest,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
    transport=Depends(get_notion_transport),
    worker: Worker = Depends(get_worker),
):
    return await _import(db, user, _client(db, user, transport), body.page_ids, worker)


@router.post("/sync", response_model=ImportResult)
async def sync(
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
    transport=Depends(get_notion_transport),
    worker: Worker = Depends(get_worker),
):
    """Re-fetch every imported page and update the ones that changed in Notion."""
    ids = [
        e.removeprefix("notion:")
        for e in db.scalars(
            select(Note.external_id).where(Note.owner_id == user.id, Note.external_id.like("notion:%"))
        )
    ]
    if not ids:
        nb = _notebook(db, user)
        return ImportResult(notebook_id=nb.id if nb else "", added=0, updated=0, unchanged=0, failed=[])
    return await _import(db, user, _client(db, user, transport), ids, worker)
