"""[[Wikilink]] parsing and resolution.

Syntax: [[Title]], [[Title|shown text]], and [[Notebook/Title]] to pick a notebook explicitly.
[[Title]] resolves to a note with that title in the source note's notebook if there is one,
otherwise to the most recently edited note with that title anywhere.
"""

import re
from dataclasses import dataclass

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import Note, Notebook, NoteLink

WIKILINK_RE = re.compile(r"\[\[([^\[\]\n|]+?)(?:\|[^\[\]\n]*)?\]\]")


@dataclass(frozen=True)
class ParsedLink:
    target: str  # raw text inside the brackets, before any "|"
    position: int


def parse_links(body: str) -> list[ParsedLink]:
    return [
        ParsedLink(m.group(1).strip(), m.start()) for m in WIKILINK_RE.finditer(body) if m.group(1).strip()
    ]


def _split_target(db: Session, owner_id: str, target: str) -> tuple[str | None, str]:
    """Return (notebook_key, title_key). "A/B" means notebook A, title B only if notebook A exists;
    otherwise the whole text is a title (titles may contain slashes)."""
    if "/" in target:
        nb, title = (part.strip() for part in target.split("/", 1))
        exists = db.scalar(
            select(Notebook.id).where(Notebook.owner_id == owner_id, func.lower(Notebook.name) == nb.lower())
        )
        if exists and title:
            return nb.lower(), title.lower()
    return None, target.lower()


def sync_links(db: Session, note: Note) -> None:
    """Replace a note's stored links with the ones currently in its body."""
    db.execute(delete(NoteLink).where(NoteLink.src_note_id == note.id))
    for link in parse_links(note.body_md):
        nb_key, title_key = _split_target(db, note.owner_id, link.target)
        db.add(
            NoteLink(
                owner_id=note.owner_id,
                src_note_id=note.id,
                target_key=title_key,
                target_notebook_key=nb_key,
                position=link.position,
            )
        )


def resolve(
    db: Session, owner_id: str, title_key: str, notebook_key: str | None, from_notebook_id: str | None
) -> Note | None:
    query = select(Note).where(Note.owner_id == owner_id, func.lower(Note.title) == title_key)
    if notebook_key is not None:
        query = query.join(Notebook).where(func.lower(Notebook.name) == notebook_key)
    candidates = db.scalars(query.order_by(Note.updated_at.desc())).all()
    if not candidates:
        return None
    if from_notebook_id is not None:
        for note in candidates:
            if note.notebook_id == from_notebook_id:
                return note
    return candidates[0]


def resolve_text(db: Session, owner_id: str, target: str, from_notebook_id: str | None) -> Note | None:
    nb_key, title_key = _split_target(db, owner_id, target)
    return resolve(db, owner_id, title_key, nb_key, from_notebook_id)


def backlinks(db: Session, note: Note) -> list[tuple[Note, NoteLink]]:
    """Notes whose links resolve to `note`, with the link (for context). One entry per source note."""
    rows = db.execute(
        select(NoteLink, Note)
        .join(Note, Note.id == NoteLink.src_note_id)
        .where(NoteLink.owner_id == note.owner_id, NoteLink.target_key == note.title.lower())
        .order_by(Note.updated_at.desc(), NoteLink.position)
    ).all()
    seen: set[str] = set()
    result = []
    for link, src in rows:
        if src.id in seen or src.id == note.id:
            continue
        target = resolve(db, note.owner_id, link.target_key, link.target_notebook_key, src.notebook_id)
        if target is not None and target.id == note.id:
            seen.add(src.id)
            result.append((src, link))
    return result


def context_around(body: str, position: int, radius: int = 90) -> str:
    start = max(0, position - radius)
    end = min(len(body), position + radius)
    text = " ".join(body[start:end].split())
    return ("…" if start > 0 else "") + text + ("…" if end < len(body) else "")
