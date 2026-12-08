from fastapi.testclient import TestClient

from app.api.health import get_llm
from app.main import app


class FakeLLM:
    def __init__(self, ok: bool):
        self.ok = ok

    async def health(self):
        return {"ok": self.ok} if self.ok else {"ok": False, "error": "unreachable"}


def _client(llm_ok: bool) -> TestClient:
    app.dependency_overrides[get_llm] = lambda: FakeLLM(llm_ok)
    return TestClient(app)


def test_health_ok_when_db_and_llm_up():
    r = _client(True).get("/api/health")
    assert r.status_code == 200
    assert r.json()["ok"] is True
    assert r.json()["database"]["ok"] is True


def test_health_reports_llm_down_without_failing():
    r = _client(False).get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is False
    assert body["llm"]["error"] == "unreachable"
