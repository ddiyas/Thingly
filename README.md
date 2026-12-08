# Thingly

Thingly is a privacy-first, local notebook app with AI assistance layered in as a secondary feature. It is designed to feel like a simple writing surface, not a chat app, and it is built around local inference and local persistence rather than a cloud service.

![Thingly](docs/screenshots/note-light.png)

## What It Does

- Organize notes into notebooks (Personal, Research, Ideas, …) in a sidebar; notes save automatically.
- Write in a calm, distraction-free markdown editor.
- Link notes across notebooks by typing `[[` — suggestions appear as you type; Ctrl/⌘-click a link to open it, or to create the note if it doesn't exist yet. `[[Notebook/Title]]` picks an exact notebook.
- See every note that links to the current one in the **Backlinks** panel.
- Press `Shift+Enter` to ask your **thinking partner**: it reads the page and leaves a short note in the margin — a question, a tension, a distinction you might be blurring. Margin notes are stored separately from your writing.
- Find or create any note with `Ctrl/⌘+K`.
- Light and dark themes (follows your system by default).
- Notes from the earlier browser-only version are moved into an "Imported" notebook automatically on first run.

## How The AI Works

The thinking partner runs on a local Ollama model through the backend (`backend/app/prompts/partner.py`). It is intentionally opinionated:

- It acts as a thinking partner, not an assistant: two to four honest, casual sentences.
- It names tensions and contradictions and pushes back; it doesn't solve, summarize, or advise.
- If Ollama isn't running, the margin says so; writing keeps working.

## Keyboard Shortcuts

| Keys | Action |
|---|---|
| `Shift+Enter` | Ask the thinking partner about the current page |
| `Ctrl/⌘+K` | Find or create a note |
| `Alt+N` | New note in the current notebook |
| `[[` | Link to a note |
| `Ctrl/⌘+click` on a link | Open it |
| `Ctrl/⌘+\` | Show/hide sidebar |
| `Ctrl/⌘+.` | Show/hide the side panel |

## Technical Constraints

- Privacy is a core constraint: notes and models run on the user's own machine. A small local Python backend stores notes in SQLite; nothing leaves the machine unless a cloud model is explicitly turned on.
- Development targets mid-size models on a GPU (e.g. an RTX 3090). Making small, quantized, CPU-friendly models the default is a goal, decided by measuring insight quality (see [docs/PLAN.md](docs/PLAN.md)).
- Prompting is intentionally strict to keep the AI reflective, concise, and non-answer-giving.

## Tech

- Frontend: React, Vite, Tailwind CSS, React Router
- Backend: Python, FastAPI, SQLAlchemy + Alembic, SQLite
- Models: Ollama

## Project Structure

- `frontend/` — the React app
  - `src/pages/Workspace.jsx` — layout, global shortcuts, theme; `NotePage.jsx` — a note with its side panel
  - `src/editor/` — CodeMirror setup: markdown styling, `[[link]]` suggestions and clicks, Shift+Enter
  - `src/hooks/useNoteDocument.js` — loading and autosaving a note (with conflict detection)
  - `src/hooks/usePartner.js` — margin notes and streaming thinking-partner replies
  - `src/state/Library.jsx` — notebooks and note list shared across the app
  - `src/components/` — sidebar, side panel, note search (⌘K), welcome screen, dialogs, status indicator
  - `src/lib/api.js` — backend client; `migrateBrowserStorage.js` — one-time import from the old version
  - `e2e/smoke.mjs` — end-to-end browser test
- `backend/` — the local API
  - `app/main.py` — FastAPI app; `app/api/` — health, notebooks, notes, partner, import endpoints
  - `app/models.py` — users, notebooks, notes, note links, margin notes; `migrations/` — Alembic
  - `app/services/links.py` — `[[wikilink]]` parsing, resolution and backlinks
  - `app/prompts/partner.py` — the thinking-partner prompt
  - `app/llm/` — model provider interface and the Ollama provider
- `docs/PLAN.md` — architecture and roadmap

## Getting Started

Requires Node 20+, Python 3.13+ with [uv](https://docs.astral.sh/uv/), and [Ollama](https://ollama.com).

1. Pull the models:
   ```bash
   ollama pull qwen3:14b         # thinking partner (change with THINGLY_CHAT_MODEL in backend/.env)
   ollama pull nomic-embed-text  # embeddings (used from Phase 2)
   ```

2. Start the backend (http://localhost:8000):
   ```bash
   cd backend
   cp .env.example .env
   uv sync
   uv run alembic upgrade head
   uv run uvicorn app.main:app --reload
   ```

3. Start the frontend (http://localhost:5173) in another terminal:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

The indicator in the top right of the home screen shows whether the backend, database, Ollama and models are ready. If Ollama is not running, Thingly still loads, but AI responses are unavailable.

## Checks

```bash
cd backend && uv run pytest && uv run ruff check .
cd frontend && npm run build

# End-to-end (backend on :8000 and `npm run dev` running; uses a fresh database):
cd frontend && npx playwright install chromium && npm run e2e
```
