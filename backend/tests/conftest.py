import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.api import partner as partner_api
from app.api.health import get_llm
from app.auth import current_user
from app.db import Base, get_db, make_engine
from app.main import app
from app.models import User


class FakeLLM:
    chat_model = "fake-model"

    def __init__(self, reply="Two questions are hiding in here.", fail=False, ok=True):
        self.reply, self.fail, self.ok = reply, fail, ok
        self.last_messages = None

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
    maker = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    monkeypatch.setattr(partner_api, "SessionLocal", maker)
    yield maker
    engine.dispose()


@pytest.fixture
def llm():
    return FakeLLM()


@pytest.fixture
def client(db_sessionmaker, llm):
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
