# Thingly — plan

A personal knowledge system with an LLM as its reasoning engine. You write in notebooks;
the system finds connections across them and proposes **insights** — hypotheses you accept,
reject or revise. It never edits your notes on its own.

## Core concepts

| Concept  | What it is | Example |
|----------|------------|---------|
| Notebook | Notes grouped around a purpose | AI research |
| Note     | Something you wrote (markdown) | An experiment's hypothesis |
| Insight  | A suggested relationship between notes, with quoted evidence | "Both notes are about decisions under partial observability" |

Insights are stored apart from notes, with the model and prompt version that produced them,
so their usefulness can be measured.

## Decisions so far

- **Backend:** Python, FastAPI, SQLAlchemy 2 + Alembic. SQLite for local development; the schema
  stays portable to Postgres (+ pgvector) for hosting.
- **Frontend:** React + Vite + Tailwind (the original Thingly app). Editor will move to CodeMirror 6, markdown only.
- **Models:** all model calls go through one `LLMProvider` interface. Develop against Ollama on an
  RTX 3090; making small CPU-friendly models the default is a goal, decided by Phase 7's measurements; cloud models (e.g. Claude) are optional, for harder steps or quality comparisons.
- **Multi-user from day one:** every user-owned row has `owner_id`. Local mode uses a single
  automatic user; real auth replaces `app/auth.py:current_user` later.
- **Thinking partner:** keep the original Thingly prompt and Shift+Enter interaction; it becomes
  the Phase 3 writing partner, moved behind the backend so it can use retrieval.
- **Privacy-first, local-first:** the backend runs on the user's machine; notes don't leave it unless
  the user turns on a cloud model.
- **Imports:** Notion first, read-only, from pages the user picks (not the whole workspace).

## Data model (target)

```
users(id, email, created_at)
notebooks(id, owner_id, name, purpose, source, read_only, created_at)
notes(id, owner_id, notebook_id, title, body_md, external_id, content_hash, created_at, updated_at)
note_links(src_note_id, target_key, target_notebook_key, position)  -- resolved by title when read
margin_notes(note_id, anchor_text, body, model, created_at)          -- thinking-partner replies
chunks(id, note_id, start, end, text, content_hash)
chunk_fts / chunk_vec          -- keyword (FTS5) and vector indexes, behind a search interface
insights(id, owner_id, kind, title, explanation, confidence, model, prompt_version, status, created_at)
insight_evidence(insight_id, chunk_id, quote)
insight_feedback(insight_id, action, user_note, created_at)
```

## Phases

| # | Phase | Done when |
|---|-------|-----------|
| 0 | Skeleton: FastAPI, DB + migrations, Ollama health check, status indicator in the React app | ✅ Status indicator shows DB, Ollama and model state |
| 1 | Notebook core: notes stored in the backend, CodeMirror editor, autosave, `[[wikilinks]]`, backlinks, thinking partner as margin notes, ⌘K search, redesigned UI, one-time import of browser-stored notebooks | ✅ Built; next: you write in it for a week |
| 2 | Search: chunking, FTS5, embeddings, hybrid ranking | ✅ Built (FTS5 + nomic-embed-text, reciprocal rank fusion); search lives in ⌘K under "Inside your notes" |
| 3 | Writing partner: side panel, retrieval across notebooks, citations | ✅ Built: up to 3 passages from other notes; the margin note lists them as "Looked at …" (links open the note, not yet the exact paragraph) |
| 4 | Insight engine v1: candidate search → LLM judge (JSON, must quote both notes) → inbox | ✅ Built: Keep / Not now / Not useful; quotes are checked against the notes, invented ones are dropped; kept insights appear as backlinks and in a Connections tab. Revising an insight's text is not built |
| 4b | Evaluation: labelled note pairs, acceptance rate by model and prompt | ✅ Built: 21 demo notes with 11 planted cross-notebook connections; `scripts/eval_insights.py` reports recall and lists extras; the inbox's "How it's doing" tab shows keep rates by model and prompt version. **Not yet run on real models** |
| 5 | Notion import: page picker, block → markdown conversion, read-only, background sync | ✅ Built against Notion's API (tested with a mocked Notion, not a real workspace); sync is manual ("Sync now"), not scheduled |
| 6 | Proactive insights: background worker, nightly grouping of related notes, ranked queue | ◐ Background worker indexes and scans notes after each save; insights appear in the inbox with a sidebar count. Nightly grouping and ranking are not built |
| 7 | Quantization and CPU-only: compare quantization levels and model sizes on the 4b evaluation | A measured quality/speed curve, and a CPU-only configuration |
| — | Productization: auth, hosting, billing | Depends on the local-first vs hosted decision |
