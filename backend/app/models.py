"""Core data model. Every user-owned row carries owner_id so the same schema
works for a single local user today and many hosted users later."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
)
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
    # content_hash of the text that is currently indexed for search ("" = never indexed).
    indexed_hash: Mapped[str] = mapped_column(String(64), default="", server_default="")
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
    # JSON list of {"note_id", "title", "notebook"} for passages from other notes the reply drew on.
    sources_json: Mapped[str] = mapped_column(Text, default="[]", server_default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    note: Mapped[Note] = relationship(back_populates="margin_notes")


class Chunk(Base):
    """A passage of a note, the unit of search. Keyword search uses the chunk_fts table
    (created in app/services/search.py); meaning search uses the stored embedding."""

    __tablename__ = "chunks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    note_id: Mapped[str] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"), index=True)
    start: Mapped[int] = mapped_column(Integer)
    end: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text)
    # float32 vector, L2-normalized; None until the embedding model has processed it.
    embedding: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    embed_model: Mapped[str] = mapped_column(String(100), default="")


class Insight(Base):
    """A suggested relationship between two notes in different notebooks. A hypothesis from the
    model, not a fact: the user accepts, dismisses or rejects it."""

    __tablename__ = "insights"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    note_a_id: Mapped[str] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"), index=True)
    note_b_id: Mapped[str] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"), index=True)
    # connection | tension | shared_question | builds_on
    kind: Mapped[str] = mapped_column(String(32))
    title: Mapped[str] = mapped_column(String(300))
    explanation: Mapped[str] = mapped_column(Text)
    # An open question the connection suggests exploring.
    question: Mapped[str] = mapped_column(Text, default="")
    confidence: Mapped[float] = mapped_column(Float, default=0.5)
    similarity: Mapped[float] = mapped_column(Float, default=0.0)
    # new | accepted | dismissed | rejected
    status: Mapped[str] = mapped_column(String(16), default="new", index=True)
    feedback: Mapped[str] = mapped_column(Text, default="")
    model: Mapped[str] = mapped_column(String(100), default="")
    prompt_version: Mapped[str] = mapped_column(String(32), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    evidence: Mapped[list["InsightEvidence"]] = relationship(
        back_populates="insight", cascade="all, delete-orphan"
    )


class InsightEvidence(Base):
    """A quote from one of the two notes. Quotes are checked against the note text, so the model
    cannot invent evidence."""

    __tablename__ = "insight_evidence"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    insight_id: Mapped[str] = mapped_column(ForeignKey("insights.id", ondelete="CASCADE"), index=True)
    note_id: Mapped[str] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"))
    quote: Mapped[str] = mapped_column(Text)

    insight: Mapped[Insight] = relationship(back_populates="evidence")


class PairCheck(Base):
    """Remembers which pairs of notes were already judged, at which versions, so unchanged pairs
    are never sent to the model twice."""

    __tablename__ = "pair_checks"
    __table_args__ = (UniqueConstraint("owner_id", "pair_key"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    pair_key: Mapped[str] = mapped_column(String(80))  # "<smaller id>:<larger id>"
    versions_key: Mapped[str] = mapped_column(String(140))  # content hashes of both notes
    found_insight: Mapped[bool] = mapped_column(Boolean, default=False)
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Setting(Base):
    """Per-user key/value settings (e.g. the Notion integration token). Stored locally only."""

    __tablename__ = "settings"
    __table_args__ = (UniqueConstraint("owner_id", "key"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    key: Mapped[str] = mapped_column(String(100))
    value: Mapped[str] = mapped_column(Text, default="")
