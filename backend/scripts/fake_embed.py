"""A deterministic stand-in for an embedding model (also used by tests/). For UI work and demos
without Ollama: see scripts/fake_ollama.py.

Words are mapped to concepts (so "uncertain" and "incomplete information" land close together),
and each concept to a fixed random direction. Crude, but it behaves like a real embedding model
for the purposes of testing retrieval and candidate selection."""

import hashlib
import re

import numpy as np

DIM = 256

CONCEPTS = {
    "uncertainty": "uncertain uncertainty incomplete partial missing unknown unsure ambiguity ambiguous "
    "observability observable hidden information picture fog guess guessing",
    "decision": "decide deciding decision decisions choice choices choose choosing act action actions policy",
    "agent": "agent agents rl reinforcement reward rewards pomdp mdp belief beliefs",
    "learning": "learn learning learned study studying practice memory memorize recall spaced repetition",
    "habit": "habit habits routine routines procrastinate procrastination discipline consistency streak",
    "startup": "startup startups founder founders customers market product pricing revenue",
    "feedback": "feedback signal signals loop loops measure metrics evaluate evaluation",
    "attention": "attention focus distraction distracted deep shallow flow",
    "sleep": "sleep tired energy rest",
    "explore": "explore exploration exploit exploitation curiosity novelty try trying experiment experiments",
}
WORD_TO_CONCEPT = {w: c for c, words in CONCEPTS.items() for w in words.split()}


def _direction(token: str) -> np.ndarray:
    seed = int.from_bytes(hashlib.sha256(token.encode()).digest()[:8], "little")
    return np.random.default_rng(seed).standard_normal(DIM)


def embed_text(text: str) -> list[float]:
    v = np.zeros(DIM)
    for word in re.findall(r"[a-z]+", text.lower()):
        if len(word) < 3:
            continue
        concept = WORD_TO_CONCEPT.get(word) or WORD_TO_CONCEPT.get(word.rstrip("s"))
        if concept:
            v += 4.0 * _direction("concept:" + concept)
        v += 0.2 * _direction("word:" + word)
    n = np.linalg.norm(v)
    return (v / n if n else v).tolist()
