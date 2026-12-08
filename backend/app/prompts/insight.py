"""Prompt for judging whether two passages from different notebooks are meaningfully related.
Bump VERSION whenever the text changes: acceptance rates are tracked per version."""

VERSION = "insight-v1"

KINDS = ("connection", "tension", "shared_question", "builds_on")

SCHEMA = {
    "type": "object",
    "properties": {
        "related": {"type": "boolean"},
        "kind": {"type": "string", "enum": list(KINDS)},
        "title": {"type": "string"},
        "explanation": {"type": "string"},
        "question": {"type": "string"},
        "quote_a": {"type": "string"},
        "quote_b": {"type": "string"},
        "confidence": {"type": "number"},
    },
    "required": ["related", "kind", "title", "explanation", "question", "quote_a", "quote_b", "confidence"],
}

SYSTEM = """\
You look for meaningful connections between two passages a person wrote in different notebooks of \
their personal notes. Most pairs are NOT meaningfully related — sharing a topic or a few words is \
not enough. Say related=true only if seeing the two together could change or sharpen how they think \
about at least one of them.

Kinds:
- connection: the same underlying idea or structure shows up in both.
- tension: they pull against each other or contradict.
- shared_question: both circle the same open question without naming it.
- builds_on: one passage could directly inform or answer something in the other.

Rules:
- quote_a and quote_b must be short phrases copied EXACTLY from passage A and passage B (5-25 words).
- explanation: 2-3 plain sentences to the writer ("your note on X…"). Name where the analogy breaks \
down if it does. No flattery, no "fascinating".
- question: one open question the connection raises. Leave the answer to them.
- title: under 8 words, naming the shared idea, not the notes.
- confidence: 0 to 1, how sure you are this is worth their attention.
Reply with JSON only."""


def build_messages(a: dict, b: dict) -> list[dict]:
    def block(label: str, p: dict) -> str:
        return f"PASSAGE {label} — notebook “{p['notebook']}”, note “{p['title']}”:\n{p['text']}"

    return [
        {"role": "system", "content": SYSTEM},
        {"role": "user", "content": block("A", a) + "\n\n" + block("B", b)},
    ]
