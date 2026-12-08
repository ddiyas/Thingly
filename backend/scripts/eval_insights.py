"""Evaluate the insight engine on the demo notes, with the models configured in .env.

    uv run python -m scripts.eval_insights

Builds a throwaway database, loads the demo notebooks, indexes them and runs the insight engine,
then compares what it found with the connections deliberately written into the demo notes
(app/demo/notes.py: PLANTED). Prints recall on planted pairs and every extra suggestion, so a
prompt or model change can be judged by more than gut feeling. Takes a few minutes on a GPU."""

import asyncio
import sys
import tempfile
import time

from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app.api.demo import load_demo
from app.api.health import get_llm
from app.db import Base, make_engine
from app.demo.notes import PLANTED
from app.models import Insight, Note, User
from app.prompts import insight as insight_prompt
from app.services import search
from app.services.insights import scan_after_index
from app.services.worker import Worker


async def main() -> int:
    llm = get_llm()
    health = await llm.health()
    if (
        not health.get("ok")
        or not health.get("chat_model_installed")
        or not health.get("embed_model_installed")
    ):
        print("Models not ready:", health)
        return 1
    with tempfile.TemporaryDirectory() as tmp:
        engine = make_engine(f"sqlite:///{tmp}/eval.db")
        Base.metadata.create_all(engine)
        with engine.begin() as conn:
            search.ensure_schema(conn)
        maker = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
        with maker() as db:
            user = User(email="eval@localhost")
            db.add(user)
            db.commit()
            notes = load_demo(db, user)
        worker = Worker(maker, lambda: llm, after_index=scan_after_index)
        for n in notes:
            worker.enqueue(n.id)
        start = time.time()
        await worker.run_pending()
        elapsed = time.time() - start

        with maker() as db:
            titles = {n.id: n.title for n in db.scalars(select(Note))}
            found = db.scalars(select(Insight)).all()
        pairs = {frozenset((titles[i.note_a_id], titles[i.note_b_id])): i for i in found}
        planted = {frozenset((a, b)): kind for a, b, kind in PLANTED}

        print(
            f"\nModel {health['chat_model']} · embeddings {health['embed_model']} · {insight_prompt.VERSION}"
        )
        print(f"Indexed and scanned {len(notes)} notes in {elapsed:.0f}s\n")
        hit = [p for p in planted if p in pairs]
        print(f"Planted connections found: {len(hit)}/{len(planted)}")
        for p, kind in planted.items():
            mark = "✓" if p in pairs else "·"
            a, b = sorted(p)
            print(f"  {mark} {a}  ↔  {b}  ({kind})" + (f" — “{pairs[p].title}”" if p in pairs else ""))
        extra = [i for p, i in pairs.items() if p not in planted]
        print(f"\nOther suggestions ({len(extra)}) — read these and judge them yourself:")
        for i in extra:
            print(
                f"  ? {titles[i.note_a_id]}  ↔  {titles[i.note_b_id]} — “{i.title}” ({i.kind}, {i.confidence:.2f})"
            )
            print(f"      {i.explanation}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
