from app.api.health import get_llm
from app.main import app
from tests.conftest import FakeLLM


def test_health_ok_when_db_and_llm_up(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["ok"] is True
    assert r.json()["database"]["ok"] is True


def test_health_reports_llm_down_without_failing(client):
    app.dependency_overrides[get_llm] = lambda: FakeLLM(ok=False)
    body = client.get("/api/health").json()
    assert body["ok"] is False
    assert body["llm"]["error"] == "unreachable"
