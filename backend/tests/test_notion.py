import httpx
import pytest

from app.api.notion import get_notion_transport
from app.main import app

TOKEN = "secret_test_token_123"


def rt(text, **annotations):
    return {"plain_text": text, "annotations": annotations, "href": None}


class FakeNotion:
    """Answers the Notion API endpoints Thingly uses, in Notion's response format."""

    def __init__(self):
        self.pages = {
            "page-1": {"title": "Reading notes: Thinking in Bets", "edited": "2026-11-01T10:00:00.000Z"},
            "page-2": {"title": "Startup ideas", "edited": "2026-11-02T10:00:00.000Z"},
        }
        self.blocks = {
            "page-1": [
                {
                    "id": "b1",
                    "type": "heading_2",
                    "heading_2": {"rich_text": [rt("Key idea")]},
                    "has_children": False,
                },
                {
                    "id": "b2",
                    "type": "paragraph",
                    "paragraph": {
                        "rich_text": [
                            rt("Decisions are bets made with "),
                            rt("incomplete information", bold=True),
                            rt("."),
                        ]
                    },
                    "has_children": False,
                },
                {
                    "id": "b3",
                    "type": "bulleted_list_item",
                    "bulleted_list_item": {"rich_text": [rt("Resulting")]},
                    "has_children": True,
                },
                {"id": "b5", "type": "image", "image": {}, "has_children": False},
                {
                    "id": "b6",
                    "type": "to_do",
                    "to_do": {"rich_text": [rt("Re-read ch. 3")], "checked": True},
                    "has_children": False,
                },
            ],
            "b3": [
                {
                    "id": "b4",
                    "type": "bulleted_list_item",
                    "bulleted_list_item": {"rich_text": [rt("judging a decision by its outcome")]},
                    "has_children": False,
                }
            ],
            "page-2": [
                {
                    "id": "c1",
                    "type": "paragraph",
                    "paragraph": {"rich_text": [rt("A tutor that asks questions.")]},
                    "has_children": False,
                }
            ],
        }
        self.calls = []

    def page_obj(self, pid):
        p = self.pages[pid]
        return {
            "object": "page",
            "id": pid,
            "url": f"https://notion.so/{pid}",
            "last_edited_time": p["edited"],
            "properties": {"Name": {"type": "title", "title": [rt(p["title"])]}},
        }

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.calls.append(request.url.path)
        if request.headers.get("Authorization") != f"Bearer {TOKEN}":
            return httpx.Response(401, json={"message": "unauthorized"})
        path = request.url.path.removeprefix("/v1")
        if path == "/users/me":
            return httpx.Response(200, json={"bot": {"workspace_name": "Diya's Notion"}})
        if path == "/search":
            return httpx.Response(
                200, json={"results": [self.page_obj(p) for p in self.pages], "has_more": False}
            )
        if path.startswith("/pages/"):
            return httpx.Response(200, json=self.page_obj(path.split("/")[2]))
        if path.startswith("/blocks/"):
            return httpx.Response(
                200, json={"results": self.blocks.get(path.split("/")[2], []), "has_more": False}
            )
        return httpx.Response(404)


@pytest.fixture
def notion(client):
    fake = FakeNotion()
    app.dependency_overrides[get_notion_transport] = lambda: httpx.MockTransport(fake.handler)
    return fake


def test_connect_rejects_bad_token(client, notion):
    r = client.post("/api/notion/connect", json={"token": "wrong_token_value"})
    assert r.status_code == 400
    assert client.get("/api/notion/status").json()["connected"] is False


def test_import_pages_read_only_with_markdown(client, notion):
    status = client.post("/api/notion/connect", json={"token": TOKEN}).json()
    assert status == {
        "connected": True,
        "workspace": "Diya's Notion",
        "imported_pages": 0,
        "notebook_id": None,
    }

    pages = client.get("/api/notion/pages").json()
    assert [p["title"] for p in pages] == ["Reading notes: Thinking in Bets", "Startup ideas"]
    assert not any(p["imported"] for p in pages)

    result = client.post("/api/notion/import", json={"page_ids": ["page-1"]}).json()
    assert (result["added"], result["updated"], result["failed"]) == (1, 0, [])

    [nb] = [n for n in client.get("/api/notebooks").json() if n["source"] == "notion"]
    assert nb["read_only"] is True and nb["name"] == "Notion"
    [summary] = client.get("/api/notes", params={"notebook_id": nb["id"]}).json()
    note = client.get(f"/api/notes/{summary['id']}").json()
    assert note["title"] == "Reading notes: Thinking in Bets"
    assert note["body_md"] == (
        "## Key idea\n\nDecisions are bets made with **incomplete information**.\n\n"
        "- Resulting\n  - judging a decision by its outcome\n- [x] Re-read ch. 3\n"
    )
    # Read-only: can't be edited in Thingly.
    assert (
        client.patch(
            f"/api/notes/{note['id']}", json={"version": note["version"], "body_md": "x"}
        ).status_code
        == 403
    )
    assert client.get("/api/notion/pages").json()[0]["imported"] is True


def test_sync_updates_changed_pages_only(client, notion):
    client.post("/api/notion/connect", json={"token": TOKEN})
    client.post("/api/notion/import", json={"page_ids": ["page-1", "page-2"]})

    notion.blocks["page-2"][0]["paragraph"]["rich_text"] = [rt("A tutor that only asks questions.")]
    result = client.post("/api/notion/sync").json()
    assert (result["added"], result["updated"], result["unchanged"]) == (0, 1, 1)

    hits = client.post("/api/index/run") and client.get("/api/search", params={"q": "tutor"}).json()
    assert "only asks questions" in hits[0]["passage"]


def test_disconnect_keeps_imported_pages(client, notion):
    client.post("/api/notion/connect", json={"token": TOKEN})
    client.post("/api/notion/import", json={"page_ids": ["page-2"]})
    status = client.delete("/api/notion/connect").json()
    assert status["connected"] is False and status["imported_pages"] == 1
    assert client.get("/api/notion/pages").status_code == 400
