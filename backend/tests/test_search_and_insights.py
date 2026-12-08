import json

from app.api.health import get_llm
from app.main import app
from app.services.chunking import chunk
from tests.conftest import FakeLLM
from tests.test_notes import make_note, make_notebook

RL = (
    "Reinforcement learning agents in a POMDP never see the full state. The agent keeps a belief over "
    "hidden states and has to act anyway, choosing actions under partial observability."
)
PERSONAL = (
    "I keep making decisions with incomplete information about my future. I wait for the full picture, "
    "but it never comes, and the uncertainty makes every choice feel like a guess."
)
UNRELATED = (
    "Sourdough needs a warm kitchen. Feed the starter twice a day and keep the crust thick and dark brown."
)


def index(client):
    assert client.post("/api/index/run").status_code == 200


def test_chunking_keeps_paragraphs_and_offsets():
    body = "First short paragraph.\n\nSecond one.\n\n" + ("A long sentence about things. " * 60)
    passages = chunk(body)
    assert len(passages) >= 2
    for p in passages:
        assert body[p.start : p.end].strip() == p.text
        assert len(p.text) <= 1100


def test_keyword_and_meaning_search(client):
    research, personal = make_notebook(client, "Research"), make_notebook(client, "Personal")
    make_note(client, research["id"], "POMDPs", RL)
    make_note(client, personal["id"], "Waiting for clarity", PERSONAL)
    make_note(client, personal["id"], "Bread", UNRELATED)
    index(client)

    status = client.get("/api/index/status").json()
    assert status["notes"] == 3 and status["embedded_passages"] == status["passages"] > 0

    # Keyword: prefix of the last word matches while typing.
    hits = client.get("/api/search", params={"q": "sourd"}).json()
    assert [h["note"]["title"] for h in hits] == ["Bread"]
    assert hits[0]["keyword"] is True

    # Meaning: no shared words with either note, but both are about uncertainty.
    titles = [
        h["note"]["title"] for h in client.get("/api/search", params={"q": "acting when unsure"}).json()
    ]
    assert "Bread" not in titles[:2]
    assert {"POMDPs", "Waiting for clarity"} <= set(titles)


def test_search_falls_back_to_keywords_without_embedding_model(client):
    app.dependency_overrides[get_llm] = lambda: FakeLLM(embed_fail=True)
    nb = make_notebook(client)
    make_note(client, nb["id"], "Bread", UNRELATED)
    index(client)
    status = client.get("/api/index/status").json()
    assert status["embeddings_ok"] is False and status["embedded_passages"] == 0
    assert [h["note"]["title"] for h in client.get("/api/search", params={"q": "starter"}).json()] == [
        "Bread"
    ]


def test_edits_reindex_and_deletes_clean_up(client):
    nb = make_notebook(client)
    note = make_note(client, nb["id"], "Bread", UNRELATED)
    index(client)
    client.patch(f"/api/notes/{note['id']}", json={"version": 1, "body_md": "Now about kayaks."})
    index(client)
    assert client.get("/api/search", params={"q": "sourdough"}).json() == []
    assert len(client.get("/api/search", params={"q": "kayaks"}).json()) == 1
    client.delete(f"/api/notes/{note['id']}")
    assert client.get("/api/search", params={"q": "kayaks"}).json() == []


def test_insight_found_across_notebooks_with_verified_quotes(client, llm):
    research, personal = make_notebook(client, "Research"), make_notebook(client, "Personal")
    a = make_note(client, research["id"], "POMDPs", RL)
    b = make_note(client, personal["id"], "Waiting for clarity", PERSONAL)
    make_note(client, personal["id"], "Bread", UNRELATED)
    index(client)

    inbox = client.get("/api/insights").json()
    assert len(inbox) == 1
    ins = inbox[0]
    assert {ins["a"]["note"]["id"], ins["b"]["note"]["id"]} == {a["id"], b["id"]}
    assert ins["a"]["quote"] and ins["b"]["quote"]
    assert ins["prompt_version"] == "insight-v1"
    assert client.get("/api/insights/count").json() == {"new": 1}

    # Re-running never re-judges an unchanged pair.
    judged = len(llm.judged)
    index(client)
    client.post("/api/insights/scan")
    assert len(llm.judged) == judged
    assert len(client.get("/api/insights").json()) == 1


def test_no_insights_within_the_same_notebook(client):
    nb = make_notebook(client)
    make_note(client, nb["id"], "POMDPs", RL)
    make_note(client, nb["id"], "Waiting for clarity", PERSONAL)
    index(client)
    assert client.get("/api/insights").json() == []


def test_invented_quotes_are_discarded(client, llm):
    llm.verdict = {
        "related": True,
        "kind": "connection",
        "title": "x",
        "explanation": "y",
        "question": "z",
        "quote_a": "a sentence that appears in neither note at all",
        "quote_b": "another invented sentence about nothing",
        "confidence": 0.9,
    }
    research, personal = make_notebook(client, "Research"), make_notebook(client, "Personal")
    make_note(client, research["id"], "POMDPs", RL)
    make_note(client, personal["id"], "Waiting for clarity", PERSONAL)
    index(client)
    assert llm.judged, "the pair should have been judged"
    assert client.get("/api/insights").json() == []


def test_decisions_backlinks_and_stats(client):
    research, personal = make_notebook(client, "Research"), make_notebook(client, "Personal")
    a = make_note(client, research["id"], "POMDPs", RL)
    make_note(client, personal["id"], "Waiting for clarity", PERSONAL)
    index(client)
    ins = client.get("/api/insights").json()[0]

    decided = client.post(f"/api/insights/{ins['id']}/decide", json={"action": "accept"}).json()
    assert decided["status"] == "accepted"
    assert client.get("/api/insights").json() == []  # inbox shows only new ones
    backlinks = client.get(f"/api/notes/{a['id']}/backlinks").json()
    assert [(b["note"]["title"], b["via"]) for b in backlinks] == [("Waiting for clarity", "insight")]

    stats = client.get("/api/insights/stats").json()
    assert stats["by_status"] == {"accepted": 1}
    assert stats["by_kind"]["connection"]["acceptance_rate"] == 1.0

    client.post(f"/api/insights/{ins['id']}/decide", json={"action": "reject", "feedback": "too shallow"})
    assert client.get(f"/api/notes/{a['id']}/backlinks").json() == []
    assert client.get("/api/insights/stats").json()["by_kind"]["connection"]["acceptance_rate"] == 0.0


def test_partner_draws_on_related_notes(client, llm):
    research, personal = make_notebook(client, "Research"), make_notebook(client, "Personal")
    make_note(client, research["id"], "POMDPs", RL)
    make_note(client, personal["id"], "Bread", UNRELATED)
    note = make_note(client, personal["id"], "Waiting for clarity", PERSONAL)
    index(client)

    res = client.post(f"/api/notes/{note['id']}/partner", json={"anchor_text": PERSONAL})
    streamed = json.loads(res.text.strip().splitlines()[-1])["margin"]
    [margin] = client.get(f"/api/notes/{note['id']}/margin").json()
    assert [s["title"] for s in margin["sources"]] == ["POMDPs"]
    assert streamed["sources"] == margin["sources"]
    assert "POMDPs" in llm.last_messages[1]["content"]
