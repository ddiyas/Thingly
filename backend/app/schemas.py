from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class NotebookCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    purpose: str = ""


class NotebookUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    purpose: str | None = None


class NotebookOut(_Out):
    id: str
    name: str
    purpose: str
    source: str
    read_only: bool
    created_at: datetime
    note_count: int = 0


class NoteCreate(BaseModel):
    notebook_id: str
    title: str = Field(default="Untitled", max_length=500)
    body_md: str = ""


class NoteUpdate(BaseModel):
    # The version the client last loaded; the save is refused if the note has changed since.
    version: int
    title: str | None = Field(default=None, max_length=500)
    body_md: str | None = None
    notebook_id: str | None = None


class NoteSummary(_Out):
    id: str
    notebook_id: str
    title: str
    updated_at: datetime
    snippet: str = ""


class NoteOut(_Out):
    id: str
    notebook_id: str
    title: str
    body_md: str
    version: int
    read_only: bool = False
    created_at: datetime
    updated_at: datetime


class Backlink(BaseModel):
    note: NoteSummary
    notebook_name: str
    context: str
    via: str = "link"  # "link" ([[wikilink]]) or "insight" (accepted from the insight inbox)


class MarginSource(BaseModel):
    note_id: str
    title: str
    notebook: str


class MarginNoteOut(_Out):
    id: str
    note_id: str
    anchor_text: str
    body: str
    model: str
    created_at: datetime
    sources: list[MarginSource] = []

    @classmethod
    def of(cls, m) -> "MarginNoteOut":
        import json

        sources = [MarginSource(**x) for x in json.loads(m.sources_json or "[]")]
        return cls.model_validate(m).model_copy(update={"sources": sources})


class PartnerRequest(BaseModel):
    # Passage the user was writing when they asked; used as the anchor shown in the margin.
    anchor_text: str = ""


class BrowserBlock(BaseModel):
    type: str
    text: str = ""


class BrowserNotebook(BaseModel):
    id: str
    title: str = "Untitled"
    createdAt: int | None = None  # noqa: N815  (field names match the old browser format)
    updatedAt: int | None = None  # noqa: N815
    blocks: list[BrowserBlock] = []


class BrowserImport(BaseModel):
    notebooks: list[BrowserNotebook]


class ImportResult(BaseModel):
    notebook_id: str | None
    imported: int
    skipped: int
