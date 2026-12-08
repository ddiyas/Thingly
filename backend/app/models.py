"""Core data model. Every user-owned row carries owner_id so the same schema
works for a single local user today and many hosted users later."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    email: Mapped[str] = mapped_column(String(320), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Notebook(Base):
    __tablename__ = "notebooks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    purpose: Mapped[str] = mapped_column(Text, default="")
    # "native" for notebooks written in the app; "notion", "obsidian", ... for imports.
    source: Mapped[str] = mapped_column(String(32), default="native")
    read_only: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    notes: Mapped[list["Note"]] = relationship(back_populates="notebook", cascade="all, delete-orphan")


class Note(Base):
    __tablename__ = "notes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    notebook_id: Mapped[str] = mapped_column(ForeignKey("notebooks.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(500), default="Untitled")
    body_md: Mapped[str] = mapped_column(Text, default="")
    # Id of the page in the source system (e.g. a Notion page id) for imported notes.
    external_id: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    content_hash: Mapped[str] = mapped_column(String(64), default="")
    # Incremented on every save; a save must name the version it was based on (conflict detection).
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)

    notebook: Mapped[Notebook] = relationship(back_populates="notes")
    margin_notes: Mapped[list["MarginNote"]] = relationship(
        back_populates="note", cascade="all, delete-orphan", order_by="MarginNote.created_at"
    )


class NoteLink(Base):
    """A [[wikilink]] written in a note. Stored by target title (not id) so a link can point at a
    note that doesn't exist yet; it is resolved to a note when read."""

    __tablename__ = "note_links"
    __table_args__ = (Index("ix_note_links_owner_target", "owner_id", "target_key"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    src_note_id: Mapped[str] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"), index=True)
    # Lower-cased target title, and lower-cased notebook name for [[Notebook/Title]] links.
    target_key: Mapped[str] = mapped_column(String(500))
    target_notebook_key: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Where the link appears in the source body, for showing context in backlinks.
    position: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class MarginNote(Base):
    """A thinking-partner reply attached to a note. Kept apart from the note body so the user's
    own writing is never mixed with model output."""

    __tablename__ = "margin_notes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    note_id: Mapped[str] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"), index=True)
    # The passage the user was writing when they asked (may be empty).
    anchor_text: Mapped[str] = mapped_column(Text, default="")
    body: Mapped[str] = mapped_column(Text)
    model: Mapped[str] = mapped_column(String(100), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    note: Mapped[Note] = relationship(back_populates="margin_notes")
