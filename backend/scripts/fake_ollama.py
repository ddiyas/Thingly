"""A stand-in for Ollama, for working on the interface (or running the e2e test) without a GPU.

    uv run python -m scripts.fake_ollama        # listens on 127.0.0.1:11434

It is NOT a language model. Embeddings come from a small table of concepts (scripts/fake_embed.py);
the thinking partner returns canned replies; the insight judge calls two passages related only if
they share a concept, and quotes their first sentence. Good enough to see every screen work.

Its embeddings score related text lower than real models, so start the backend with lower cutoffs:
    THINGLY_INSIGHT_MIN_SIMILARITY=0.45 THINGLY_PARTNER_MIN_SIMILARITY=0.35 uv run uvicorn app.main:app"""

import json
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from scripts.fake_embed import WORD_TO_CONCEPT, embed_text

MODELS = [{"name": "qwen3:14b"}, {"name": "nomic-embed-text:latest"}]
REPLIES = [
    "You're treating 'not enough information' as one problem, but it sounds like two: not knowing the facts, "
    "and not knowing what you want. Which one is actually stopping you?",
    "This reads like two questions folded into one — whether the method works, and whether it works for you. "
    "Your evidence so far only speaks to the first.",
    "You call it a rut, but everything you list is something you chose for a reason. What would have to be "
    "true for repeating to be the right call?",
]
TITLES = {
    "uncertainty": "Acting without the full picture",
    "decision": "How choices get made",
    "agent": "Agents and people",
    "learning": "Retrieval beats re-reading",
    "habit": "What keeps a routine going",
    "feedback": "When the measure becomes the goal",
    "attention": "The cost of switching",
    "explore": "Explore or exploit",
    "startup": "Who is this for?",
}


def concepts(text: str) -> set[str]:
    return {WORD_TO_CONCEPT[w] for w in re.findall(r"[a-z]+", text.lower()) if w in WORD_TO_CONCEPT}


def first_sentence(passage: str) -> str:
    body = passage.split(":\n", 1)[-1].strip("… \n")
    sentence = re.split(r"(?<=[.!?])\s", body, maxsplit=1)[0]
    return " ".join(sentence.split()[:18])


def judge(user: str) -> dict:
    a, b = user.split("\n\nPASSAGE B", 1)
    shared = concepts(a) & concepts(b)
    if not shared:
        return {
            "related": False,
            "kind": "connection",
            "title": "",
            "explanation": "",
            "question": "",
            "quote_a": "",
            "quote_b": "",
            "confidence": 0.1,
        }
    c = sorted(shared)[0]
    note_a = re.search(r"note “(.+?)”", a).group(1)
    note_b = re.search(r"note “(.+?)”", b).group(1)
    return {
        "related": True,
        "kind": "tension" if "feel" in a.lower() and "cost" in b.lower() else "connection",
        "title": TITLES.get(c, "A shared idea"),
        "explanation": f"Your note “{note_a}” and your note “{note_b}” both turn on {c}. "
        "(Stand-in model: a real model explains the actual connection here.)",
        "question": f"Does what you worked out about {c} in one apply to the other — "
        "and where does it stop applying?",
        "quote_a": first_sentence(a),
        "quote_b": first_sentence(b.split(":\n", 1)[-1]),
        "confidence": 0.75,
    }


class Handler(BaseHTTPRequestHandler):
    replies = 0

    def _json(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self._json({"models": MODELS})

    def do_POST(self):
        req = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        if self.path == "/api/embed":
            inputs = req["input"] if isinstance(req["input"], list) else [req["input"]]
            return self._json({"embeddings": [embed_text(t) for t in inputs]})
        if self.path == "/api/chat" and req.get("format"):
            verdict = judge(req["messages"][-1]["content"])
            return self._json(
                {"message": {"role": "assistant", "content": json.dumps(verdict)}, "done": True}
            )
        if self.path == "/api/chat":
            text = REPLIES[Handler.replies % len(REPLIES)]
            Handler.replies += 1
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson")
            self.end_headers()
            for word in text.split(" "):
                self.wfile.write(
                    (json.dumps({"message": {"content": word + " "}, "done": False}) + "\n").encode()
                )
                self.wfile.flush()
                time.sleep(0.02)
            self.wfile.write((json.dumps({"message": {"content": ""}, "done": True}) + "\n").encode())
            return None
        return self._json({"error": "not found"}, 404)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print("Fake Ollama on http://127.0.0.1:11434 (stand-in, not a real model)")
    ThreadingHTTPServer(("127.0.0.1", 11434), Handler).serve_forever()
