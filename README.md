# Thingly

Thingly is a privacy-first, local notebook app with AI assistance layered in as a secondary feature. It is designed to feel like a simple writing surface, not a chat app, and it is intentionally built around lightweight local inference and local persistence rather than a cloud backend.

## What It Does

- Create, rename, and delete notebooks from a clean home screen.
- Store all notebook metadata and content in `localStorage` only.
- Open a notebook in a document-style editor with a minimal dark UI.
- Write normally with Enter for line breaks.
- Trigger the AI with `Shift+Enter`.
- Stream AI responses from a local Ollama server as they arrive.

## How The AI Works

Thingly talks to the Ollama local API at `http://localhost:11434/api/chat` using the `llama3.2` model.

The current AI behavior is intentionally opinionated:

- It acts as a thinking partner, not an assistant.
- It asks one short question meant to help the user go deeper.
- It does not solve problems or summarize.
- If Ollama is unavailable, the editor shows a small inline warning.

## Technical Constraints

The app is built around a few deliberate constraints:

- Open-weight models in the 1B-3B range are the target, so the experience stays practical on consumer hardware.
- Inference is expected to run locally through Ollama on CPU-first machines, so memory usage and latency need to stay lean.
- Retrieval is intended to happen in-browser with `transformers.js` so relevant past notes can be surfaced without introducing a remote vector service.
- Prompting is intentionally strict to compensate for small-model limits and keep the AI reflective, concise, and non-answer-giving.
- Privacy is a core constraint: notes stay local and there is no backend, auth system, or database in the current design.

## Tech

- React
- Vite
- Tailwind CSS
- React Router
- Ollama
- transformers.js

## Data Storage

Thingly does not use a backend, auth system, or database.

- Notebook metadata lives in `localStorage` under a notebook index key.
- Editor content is also stored in `localStorage`, keyed per notebook.
- Reloading the page should restore the last saved state automatically.

## Architecture Notes

- The current AI wiring is split between the editor hook and a small Ollama utility so the UI can stay simple.
- The prompt and model choice are fixed on purpose to keep behavior consistent while the system is being shaped.
- Future retrieval features should remain local-first and should not require external infrastructure.

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the dev server:
   ```bash
   npm run dev
   ```

3. Set up Ollama for AI features:
   - Install [Ollama](https://ollama.com)
   - Start the local server with:
     ```bash
     ollama serve
     ```
   - Make sure the `llama3.2` model is available locally.

If Ollama is not running, Thingly will still load normally, but AI responses will not be available.

## Keyboard Behavior

- `Enter` inserts a new line in the current writing flow.
- `Shift+Enter` sends the current notebook text to Ollama.
- AI responses stream into the document as they are returned.

## Build

```bash
npm run build
```

## Project Structure

- `src/pages/Home.jsx` - notebook grid and notebook actions
- `src/pages/Editor.jsx` - document-style editor surface
- `src/hooks/useNotes.js` - notebook storage and CRUD logic
- `src/hooks/useEditor.js` - editor state, shortcut handling, and AI wiring
- `src/utils/ollama.js` - Ollama API integration
- `src/utils/checkOllama.js` - local Ollama availability check
