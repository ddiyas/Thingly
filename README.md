# Thingly

Thingly is a privacy-first, local notebook app with AI assistance layered in as a secondary feature. It is designed to feel like a simple writing surface, not a chat app, and it is built around local inference and local persistence rather than a cloud service.

## What It Does

- Create, rename, and delete notebooks from a clean home screen.
- Store notebook metadata and content locally (in the browser today; moving to the local backend in Phase 1).
- Open a notebook in a document-style editor with a minimal dark UI.
- Write normally with Enter for line breaks.
- Trigger the AI with `Shift+Enter`.
- Stream AI responses from a local Ollama server as they arrive.

## How The AI Works

Thingly talks to the Ollama local API at `http://localhost:11434/api/chat` using the `phi3.5` model.

The current AI behavior is intentionally opinionated:

- It acts as a thinking partner, not an assistant.
- It asks one short question meant to help the user go deeper.
- It does not solve problems or summarize.
- If Ollama is unavailable, the editor shows a small inline warning.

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
  - `src/pages/Home.jsx` — notebook grid and notebook actions
  - `src/pages/Editor.jsx` — document-style editor surface
  - `src/hooks/useNotes.js` — notebook storage and CRUD logic (browser storage for now)
  - `src/hooks/useEditor.js` — editor state, shortcut handling, and AI wiring
  - `src/utils/ollama.js` — Ollama API integration
  - `src/components/SystemStatus.jsx` — backend/model readiness indicator
- `backend/` — the local API
  - `app/main.py` — FastAPI app; `app/api/health.py` — `/api/health`
  - `app/models.py` — users, notebooks, notes; `migrations/` — Alembic migrations
  - `app/llm/` — model provider interface and the Ollama provider
- `docs/PLAN.md` — architecture and roadmap

## Getting Started

Requires Node 20+, Python 3.13+ with [uv](https://docs.astral.sh/uv/), and [Ollama](https://ollama.com).

1. Pull the models:
   ```bash
   ollama pull phi3.5            # current thinking-partner model
   ollama pull qwen3:14b         # backend default chat model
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

## Keyboard Behavior

- `Enter` inserts a new line in the current writing flow.
- `Shift+Enter` sends the current notebook text to Ollama.
- AI responses stream into the document as they are returned.

## Checks

```bash
cd backend && uv run pytest && uv run ruff check .
cd frontend && npm run build
```
