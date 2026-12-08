import json

from app.api.health import get_llm
from app.main import app
from tests.conftest import FakeLLM
from tests.test_notes import make_note, make_notebook


def _lines(response):
    return [json.loads(line) for line in response.text.splitlines() if line.strip()]


def test_partner_streams_and_saves_margin_note(client, llm):
    nb = make_notebook(client)
    note = make_note(client, nb["id"], "Choices", "I keep deciding without enough information.")
    r = client.post(f"/api/notes/{note['id']}/partner", json={"anchor_text": "without enough information"})
    lines = _lines(r)
    assert "".join(line.get("delta", "") for line in lines).strip() == llm.reply
    assert lines[-1]["done"] is True

    margin = client.get(f"/api/notes/{note['id']}/margin").json()
    assert [m["body"] for m in margin] == [llm.reply]
    assert margin[0]["anchor_text"] == "without enough information"
    assert "I keep deciding" in llm.last_messages[1]["content"]

    assert client.delete(f"/api/margin/{margin[0]['id']}").status_code == 204
    assert client.get(f"/api/notes/{note['id']}/margin").json() == []


def test_partner_reports_unreachable_model(client):
    app.dependency_overrides[get_llm] = lambda: FakeLLM(fail=True)
    nb = make_notebook(client)
    note = make_note(client, nb["id"])
    lines = _lines(client.post(f"/api/notes/{note['id']}/partner", json={}))
    assert "error" in lines[-1]
    assert client.get(f"/api/notes/{note['id']}/margin").json() == []


OLD = {
    "notebooks": [
        {
            "id": "old-1",
            "title": "Untitled 07/12/2026",
            "createdAt": 1783900000000,
            "updatedAt": 1783900500000,
            "blocks": [
                {"type": "user", "text": "Why do I procrastinate?"},
                {"type": "ai", "text": "Is it the task or the uncertainty?"},
                {"type": "user", "text": "Probably uncertainty."},
            ],
        }
    ]
}


def test_browser_import_splits_text_and_ai_and_is_idempotent(client):
    first = client.post("/api/import/browser", json=OLD).json()
    assert first["imported"] == 1 and first["skipped"] == 0

    notes = client.get("/api/notes", params={"notebook_id": first["notebook_id"]}).json()
    assert len(notes) == 1
    note = client.get(f"/api/notes/{notes[0]['id']}").json()
    assert note["body_md"] == "Why do I procrastinate?\n\nProbably uncertainty."
    margin = client.get(f"/api/notes/{note['id']}/margin").json()
    assert [m["body"] for m in margin] == ["Is it the task or the uncertainty?"]
    assert margin[0]["anchor_text"] == "Why do I procrastinate?"

    again = client.post("/api/import/browser", json=OLD).json()
    assert again == {"notebook_id": first["notebook_id"], "imported": 0, "skipped": 1}
    assert [nb["name"] for nb in client.get("/api/notebooks").json()] == ["Imported"]
