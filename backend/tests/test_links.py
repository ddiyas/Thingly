from app.services.links import parse_links
from tests.test_notes import make_note, make_notebook


def test_parse_links_handles_aliases_and_ignores_empty():
    links = parse_links("See [[POMDPs]] and [[Research/Plan|the plan]], not [[ ]] or [[a\nb]].")
    assert [link.target for link in links] == ["POMDPs", "Research/Plan"]


def test_backlinks_across_notebooks_with_context(client):
    research = make_notebook(client, "Research")
    personal = make_notebook(client, "Personal")
    target = make_note(client, research["id"], "Partial observability")
    make_note(
        client,
        personal["id"],
        "Decisions",
        "Deciding without the full picture is like [[partial observability]].",
    )

    backlinks = client.get(f"/api/notes/{target['id']}/backlinks").json()
    assert len(backlinks) == 1
    assert backlinks[0]["note"]["title"] == "Decisions"
    assert backlinks[0]["notebook_name"] == "Personal"
    assert "[[partial observability]]" in backlinks[0]["context"]


def test_link_to_missing_note_connects_once_it_exists(client):
    nb = make_notebook(client)
    src = make_note(client, nb["id"], "Source", "Later: [[Future idea]]")
    target = make_note(client, nb["id"], "Future idea")
    assert [b["note"]["id"] for b in client.get(f"/api/notes/{target['id']}/backlinks").json()] == [src["id"]]


def test_duplicate_titles_prefer_same_notebook_and_notebook_prefix_is_exact(client):
    a, b = make_notebook(client, "Alpha"), make_notebook(client, "Beta")
    in_a = make_note(client, a["id"], "Plan")
    in_b = make_note(client, b["id"], "Plan")
    src = make_note(client, a["id"], "Src", "[[Plan]] and [[Beta/Plan]]")

    resolved = client.get("/api/notes/resolve", params={"target": "Plan", "from_note_id": src["id"]}).json()
    assert resolved["id"] == in_a["id"]
    exact = client.get("/api/notes/resolve", params={"target": "Beta/Plan", "from_note_id": src["id"]}).json()
    assert exact["id"] == in_b["id"]

    # Each Plan gets exactly one backlink from Src.
    assert len(client.get(f"/api/notes/{in_a['id']}/backlinks").json()) == 1
    assert len(client.get(f"/api/notes/{in_b['id']}/backlinks").json()) == 1


def test_editing_body_replaces_links(client):
    nb = make_notebook(client)
    target = make_note(client, nb["id"], "T")
    src = make_note(client, nb["id"], "S", "[[T]]")
    client.patch(f"/api/notes/{src['id']}", json={"version": 1, "body_md": "no links now"})
    assert client.get(f"/api/notes/{target['id']}/backlinks").json() == []


def test_titles_with_slashes_still_resolve(client):
    nb = make_notebook(client)
    target = make_note(client, nb["id"], "Input/output")
    src = make_note(client, nb["id"], "S", "[[Input/output]]")
    assert (
        client.get("/api/notes/resolve", params={"target": "Input/output", "from_note_id": src["id"]}).json()[
            "id"
        ]
        == target["id"]
    )
