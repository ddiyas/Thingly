import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.api import partner as partner_api
from app.api.health import get_llm
from app.auth import current_user
from app.db import Base, get_db, make_engine
from app.main import app
from app.models import User
from app.services import search
from app.services.insights import scan_after_index
from app.services.worker import Worker
from tests.fake_embed import embed_text


def first_words(passage: str, n: int = 8) -> str:
    text = re.sub(r"^.*?:\n", "", passage, count=1).strip("… \n")
    return " ".join(text.split()[:n])


class FakeLLM:
    chat_model = "fake-model"
    embed_model = "fake-embed"

    def __init__(
        self, reply="Two questions are hiding in here.", fail=False, ok=True, verdict=None, embed_fail=False
    ):
        self.reply, self.fail, self.ok = reply, fail, ok
        self.embed_fail = embed_fail
        self.last_messages = None
        # Insight judge reply; None means "related, quoting the start of each passage".
        self.verdict = verdict
        self.judged = []

    async def embed(self, texts, model=None):
        import httpx

        if self.embed_fail:
            raise httpx.ConnectError("refused")
        return [embed_text(t) for t in texts]

    async def chat_json(self, messages, schema, model=None):
        user = messages[-1]["content"]
        a, b = user.split("\n\nPASSAGE B")
        self.judged.append(user)
        if self.verdict is not None:
            return self.verdict
        return {
            "related": True,
            "kind": "connection",
            "title": "Deciding under uncertainty",
            "explanation": "Both notes are about acting without the full picture.",
            "question": "Does the analogy hold?",
            "quote_a": first_words(a),
            "quote_b": first_words(b),
            "confidence": 0.8,
        }

    async def health(self):
        return {"ok": True} if self.ok else {"ok": False, "error": "unreachable"}

    async def stream_chat(self, messages, model=None):
        import httpx

        self.last_messages = messages
        if self.fail:
            raise httpx.ConnectError("refused")
        for word in self.reply.split(" "):
            yield word + " "


@pytest.fixture
def db_sessionmaker(tmp_path, monkeypatch):
    engine = make_engine(f"sqlite:///{tmp_path / 'test.db'}")
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        search.ensure_schema(conn)
    maker = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    monkeypatch.setattr(partner_api, "SessionLocal", maker)
    yield maker
    engine.dispose()


@pytest.fixture
def llm():
    return FakeLLM()


@pytest.fixture(autouse=True)
def insight_threshold(monkeypatch):
    # The stand-in embeddings score related texts lower than real models; tests check behaviour.
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "insight_min_similarity", 0.4)
    monkeypatch.setattr(get_settings(), "partner_min_similarity", 0.4)


@pytest.fixture
def worker(db_sessionmaker, llm):
    w = Worker(
        db_sessionmaker,
        lambda: app.dependency_overrides.get(get_llm, lambda: llm)(),
        after_index=scan_after_index,
    )
    app.state.worker = w
    return w


@pytest.fixture
def client(db_sessionmaker, llm, worker):
    def _get_db():
        with db_sessionmaker() as s:
            yield s

    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_llm] = lambda: llm
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def as_user(db_sessionmaker):
    """Switch the acting user: as_user("b@example.com")."""

    def switch(email: str):
        with db_sessionmaker() as s:
            user = s.query(User).filter_by(email=email).one_or_none()
            if user is None:
                user = User(email=email)
                s.add(user)
                s.commit()
        app.dependency_overrides[current_user] = lambda: user
        return user

    return switch
