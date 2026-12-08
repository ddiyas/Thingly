"""Split a note into passages for search. Paragraphs are kept whole where possible; short ones
are merged and long ones split at sentence boundaries. Offsets point back into the note body."""

import re
from dataclasses import dataclass

TARGET = 700  # characters; roughly 120-180 words
MAX = 1100


@dataclass(frozen=True)
class Passage:
    start: int
    end: int
    text: str


_SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


def _paragraphs(body: str) -> list[tuple[int, int]]:
    spans, pos = [], 0
    for block in re.split(r"(\n\s*\n)", body):
        if block.strip() and not re.fullmatch(r"\n\s*\n", block):
            lead = len(block) - len(block.lstrip())
            spans.append((pos + lead, pos + len(block.rstrip())))
        pos += len(block)
    return spans


def _split_long(body: str, start: int, end: int) -> list[tuple[int, int]]:
    pieces, cur = [], start
    for m in _SENTENCE_END.finditer(body, start, end):
        if m.start() - cur >= TARGET:
            pieces.append((cur, m.start()))
            cur = m.end()
    pieces.append((cur, end))
    # Hard cut anything still too long (e.g. a paragraph without punctuation).
    out = []
    for s, e in pieces:
        while e - s > MAX:
            out.append((s, s + MAX))
            s += MAX
        out.append((s, e))
    return out


def chunk(body: str) -> list[Passage]:
    spans: list[tuple[int, int]] = []
    for s, e in _paragraphs(body):
        spans.extend(_split_long(body, s, e) if e - s > MAX else [(s, e)])
    merged: list[tuple[int, int]] = []
    for s, e in spans:
        if merged and (e - merged[-1][0]) <= TARGET and (merged[-1][1] - merged[-1][0]) < TARGET // 2:
            merged[-1] = (merged[-1][0], e)
        else:
            merged.append((s, e))
    return [Passage(s, e, body[s:e].strip()) for s, e in merged if body[s:e].strip()]
