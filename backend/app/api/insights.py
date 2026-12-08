from collections import defaultdict
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.health import get_llm
from app.auth import current_user
from app.db import get_db
from app.llm import LLMProvider
from app.models import Insight, Note, Notebook, User
from app.schemas import NoteSummary
from app.services.insights import scan_note

router = APIRouter(prefix="/insights", tags=["insights"])


class InsightNote(BaseModel):
    note: NoteSummary
    notebook_name: str
    quote: str


class InsightOut(BaseModel):
    id: str
    kind: str
    title: str
    explanation: str
    question: str
    confidence: float
    status: str
    feedback: str
    model: str
    prompt_version: str
    created_at: datetime
    a: InsightNote
    b: InsightNote


def to_out(db: Session, insight: Insight) -> InsightOut:
    notes = {
        n.id: n for n in db.scalars(select(Note).where(Note.id.in_([insight.note_a_id, insight.note_b_id])))
    }
    names = dict(
        db.execute(select(Notebook.id, Notebook.name).where(Notebook.owner_id == insight.owner_id)).all()
    )
    quotes = {e.note_id: e.quote for e in insight.evidence}

    def side(note_id: str) -> InsightNote:
        n = notes[note_id]
        return InsightNote(
            note=NoteSummary.model_validate(n),
            notebook_name=names.get(n.notebook_id, ""),
            quote=quotes.get(note_id, ""),
        )

    return InsightOut(
        **{
            k: getattr(insight, k)
            for k in (
                "id",
                "kind",
                "title",
                "explanation",
                "question",
                "confidence",
                "status",
                "feedback",
                "model",
                "prompt_version",
                "created_at",
            )
        },
        a=side(insight.note_a_id),
        b=side(insight.note_b_id),
    )


@router.get("", response_model=list[InsightOut])
def list_insights(
    status: str = "new",
    note_id: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    query = select(Insight).where(Insight.owner_id == user.id)
    if status != "all":
        query = query.where(Insight.status.in_(status.split(",")))
    if note_id:
        query = query.where(or_(Insight.note_a_id == note_id, Insight.note_b_id == note_id))
    insights = db.scalars(query.order_by(Insight.created_at.desc()).limit(200)).all()
    return [to_out(db, i) for i in insights]


@router.get("/count")
def count_new(db: Session = Depends(get_db), user: User = Depends(current_user)) -> dict:
    n = db.scalar(
        select(func.count()).select_from(Insight).where(Insight.owner_id == user.id, Insight.status == "new")
    )
    return {"new": n or 0}


class Decision(BaseModel):
    # accept: worth keeping (shown with both notes) · dismiss: not now · reject: wrong / not useful
    action: Literal["accept", "dismiss", "reject", "reopen"]
    feedback: str = ""


@router.post("/{insight_id}/decide", response_model=InsightOut)
def decide(
    insight_id: str, body: Decision, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    insight = db.get(Insight, insight_id)
    if insight is None or insight.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Insight not found")
    insight.status = {"accept": "accepted", "dismiss": "dismissed", "reject": "rejected", "reopen": "new"}[
        body.action
    ]
    insight.feedback = body.feedback
    insight.decided_at = None if body.action == "reopen" else datetime.now(UTC)
    db.commit()
    return to_out(db, insight)


class Stats(BaseModel):
    total: int
    by_status: dict[str, int]
    # Of decided insights (accepted + rejected + dismissed), the share accepted, per group.
    by_kind: dict[str, dict]
    by_version: dict[str, dict]


@router.get("/stats", response_model=Stats)
def stats(db: Session = Depends(get_db), user: User = Depends(current_user)):
    rows = db.execute(
        select(Insight.status, Insight.kind, Insight.model, Insight.prompt_version).where(
            Insight.owner_id == user.id
        )
    ).all()
    by_status: dict[str, int] = defaultdict(int)
    groups: dict[str, dict[str, dict]] = {
        "kind": defaultdict(lambda: defaultdict(int)),
        "version": defaultdict(lambda: defaultdict(int)),
    }
    for status, kind, model, version in rows:
        by_status[status] += 1
        for name, key in (("kind", kind), ("version", f"{model} · {version}")):
            groups[name][key][status] += 1

    def summarize(g: dict) -> dict:
        out = {}
        for key, counts in g.items():
            decided = counts["accepted"] + counts["rejected"] + counts["dismissed"]
            out[key] = {
                **counts,
                "acceptance_rate": round(counts["accepted"] / decided, 3) if decided else None,
            }
        return out

    return Stats(
        total=len(rows),
        by_status=dict(by_status),
        by_kind=summarize(groups["kind"]),
        by_version=summarize(groups["version"]),
    )


@router.post("/scan")
async def scan_all(
    db: Session = Depends(get_db), user: User = Depends(current_user), llm: LLMProvider = Depends(get_llm)
) -> dict:
    """Look for insights across all notes now. Pairs already judged (and unchanged) are skipped."""
    ids = db.scalars(select(Note.id).where(Note.owner_id == user.id).order_by(Note.updated_at.desc())).all()
    found = 0
    for note_id in ids:
        found += len(await scan_note(db, llm, note_id))
    return {"notes": len(ids), "found": found}
