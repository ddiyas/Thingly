# Thingly

Thingly is a privacy-first, local notebook app with AI assistance layered in as a secondary feature. It is designed to feel like a simple writing surface, not a chat app, and it is built around local inference and local persistence rather than a cloud service.

While you write, it quietly looks for connections between notes in *different* notebooks — a study technique in Academics that bears on a habit you wrote about in Personal — and suggests them in an Insights inbox, each with quotes from both notes so you can check it.

![Thingly](docs/screenshots/note-light.png)

![Insights inbox](docs/screenshots/insights.png)

## What It Does

- Organize notes into notebooks (Personal, Research, Ideas, …) in a sidebar; notes save automatically.
- Write in a calm, distraction-free markdown editor.
- Link notes across notebooks by typing `[[` — suggestions appear as you type; Ctrl/⌘-click a link to open it, or to create the note if it doesn't exist yet. `[[Notebook/Title]]` picks an exact notebook.
- See every note that links to the current one in the **Backlinks** panel.
- Press `Shift+Enter` to ask your **thinking partner**: it reads the page and leaves a short note in the margin — a question, a tension, a distinction you might be blurring. Margin notes are stored separately from your writing.
- Find or create any note with `Ctrl/⌘+K`.
- **Search inside your notes** from `Ctrl/⌘+K`, by keywords or by meaning (finds related passages even when the wording differs).
- The thinking partner also reads the most related passages from your *other* notes, and its margin note lists them ("Looked at …").
- **Insights**: after you save, Thingly compares the note with notes in other notebooks and asks the model whether there's a real connection, tension, shared question, or one note building on the other. Each suggestion quotes both notes (quotes the model invents are thrown away). Keep it, set it aside, or mark it not useful. Kept insights show up with both notes, under Connections and Backlinks. The "How it's doing" tab shows how often you keep suggestions, per model and prompt version.
- **Notion import** (read-only): connect an integration in Settings, pick pages, and they become a "Notion" notebook that's searched and linked like your own notes. "Sync now" pulls changes.
- **Demo notebooks**: 21 notes from a fictional student, with connections deliberately written across notebooks — load them from the welcome screen or Settings to try everything before your own notes are in, and remove them in one click.
- Light and dark themes (follows your system by default).
- Notes from the earlier browser-only version are moved into an "Imported" notebook automatically on first run.

## How The AI Works

The thinking partner runs on a local Ollama model through the backend (`backend/app/prompts/partner.py`). It is intentionally opinionated:

- It acts as a thinking partner, not an assistant: two to four honest, casual sentences.
- It names tensions and contradictions and pushes back; it doesn't solve, summarize, or advise.
- If Ollama isn't running, the margin says so; writing keeps working.

The insight engine (`backend/app/services/insights.py`, prompt in `app/prompts/insight.py`):

1. Notes are split into paragraph-sized passages and indexed for keyword (SQLite FTS5) and meaning (embeddings) search.
2. For each changed note, the closest passages from notes in *other* notebooks above a similarity threshold become candidates (top 3 notes).
3. The model judges each pair with a JSON-schema-constrained reply: is there a connection, what kind, a short explanation, a question worth asking, and one quote from each note.
4. Quotes must appear word for word in the notes, and confidence must be at least 0.5; otherwise the suggestion is dropped. Pairs already judged are not judged again unless a note changes.

Tune it in `backend/.env`: `THINGLY_INSIGHT_MIN_SIMILARITY` (default 0.55), `THINGLY_INSIGHT_CANDIDATES_PER_NOTE` (3), `THINGLY_PARTNER_MIN_SIMILARITY` (0.5).

### Measuring quality

```bash
cd backend && uv run python -m scripts.eval_insights
```

Loads the demo notes into a throwaway database, runs the real configured models over them, and prints how many of the 11 planted connections were found plus every other suggestion, for you to judge. Use it to compare models, quantization levels and prompt versions.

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
- Backend: Python, FastAPI, SQLAlchemy + Alembic, SQLite (FTS5), numpy
- Models: Ollama

## Project Structure

- `frontend/` — the React app
  - `src/pages/Workspace.jsx` — layout, global shortcuts, theme; `NotePage.jsx` — a note with its side panel
  - `src/editor/` — CodeMirror setup: markdown styling, `[[link]]` suggestions and clicks, Shift+Enter
  - `src/hooks/useNoteDocument.js` — loading and autosaving a note (with conflict detection)
  - `src/hooks/usePartner.js` — margin notes and streaming thinking-partner replies
  - `src/state/Library.jsx` — notebooks and note list shared across the app
  - `src/components/` — sidebar, side panel (Margin / Connections / Backlinks), note search (⌘K), insight cards, welcome screen, dialogs, status indicator
  - `src/pages/InsightsPage.jsx` — the insights inbox; `SettingsPage.jsx` — AI status, Notion, demo notebooks, appearance
  - `src/lib/api.js` — backend client; `migrateBrowserStorage.js` — one-time import from the old version
  - `e2e/smoke.mjs` — end-to-end browser test
- `backend/` — the local API
  - `app/main.py` — FastAPI app and the background worker; `app/api/` — health, notebooks, notes, partner, import, search, insights, notion, demo endpoints
  - `app/models.py` — users, notebooks, notes, links, margin notes, passages, insights, settings; `migrations/` — Alembic
  - `app/services/links.py` — `[[wikilink]]` parsing, resolution and backlinks
  - `app/services/` — chunking, search (keyword + meaning), the background worker, the insight engine, the Notion client
  - `app/prompts/` — the thinking-partner and insight prompts (versioned)
  - `app/demo/notes.py` — demo notebooks and the planted connections used for evaluation
  - `scripts/eval_insights.py` — insight-quality evaluation; `scripts/fake_ollama.py` — a stand-in Ollama for development without a GPU
  - `app/llm/` — model provider interface and the Ollama provider
- `docs/PLAN.md` — architecture and roadmap

## Getting Started

Requires Node 20+, Python 3.13+ with [uv](https://docs.astral.sh/uv/), and [Ollama](https://ollama.com).

1. Pull the models:
   ```bash
   ollama pull qwen3:14b         # thinking partner (change with THINGLY_CHAT_MODEL in backend/.env)
   ollama pull nomic-embed-text  # search and insights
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

The indicator at the bottom of the sidebar shows whether the backend, database, Ollama and models are ready; Settings shows more, including indexing progress. If Ollama is not running, Thingly still loads, but AI responses are unavailable and search falls back to keywords.

To try it quickly, choose **Explore with demo notebooks** on the welcome screen (or Settings → Demo notebooks). Insights start appearing within a minute or two on a GPU.

### Without a GPU

`scripts/fake_ollama.py` imitates Ollama with canned replies and crude embeddings, so you can click through every feature (the replies are obviously placeholders):

```bash
cd backend
uv run python -m scripts.fake_ollama &   # listens on :11434 — stop real Ollama first
THINGLY_INSIGHT_MIN_SIMILARITY=0.45 THINGLY_PARTNER_MIN_SIMILARITY=0.35 uv run uvicorn app.main:app
```

### Notion

1. Create an internal integration at notion.so/profile/integrations with read access only.
2. In Notion, open each page you want and add the integration under ••• → Connections.
3. In Thingly, Settings → Notion: paste the secret, pick pages, import. The secret is stored only in your local database.

## Checks

```bash
cd backend && uv run pytest && uv run ruff check .
cd frontend && npm run build

# End-to-end (backend on :8000 with a fresh database, `npm run dev` running; works with fake_ollama):
cd frontend && npx playwright install chromium && npm run e2e
```
