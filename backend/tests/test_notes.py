def make_notebook(client, name="Research"):
    r = client.post("/api/notebooks", json={"name": name})
    assert r.status_code == 201
    return r.json()


def make_note(client, notebook_id, title="Untitled", body=""):
    r = client.post("/api/notes", json={"notebook_id": notebook_id, "title": title, "body_md": body})
    assert r.status_code == 201, r.text
    return r.json()


def test_notebook_crud_and_counts(client):
    nb = make_notebook(client)
    make_note(client, nb["id"])
    listed = client.get("/api/notebooks").json()
    assert [(n["name"], n["note_count"]) for n in listed] == [("Research", 1)]

    renamed = client.patch(f"/api/notebooks/{nb['id']}", json={"name": "AI research"}).json()
    assert renamed["name"] == "AI research"

    assert client.delete(f"/api/notebooks/{nb['id']}").status_code == 204
    assert client.get("/api/notebooks").json() == []
    assert client.get("/api/notes").json() == []  # notes are deleted with their notebook


def test_note_save_increments_version_and_detects_conflicts(client):
    nb = make_notebook(client)
    note = make_note(client, nb["id"], "Draft")
    assert note["version"] == 1

    saved = client.patch(f"/api/notes/{note['id']}", json={"version": 1, "body_md": "first"}).json()
    assert saved["version"] == 2 and saved["body_md"] == "first"

    # A second tab still holding version 1 must not overwrite the newer text.
    stale = client.patch(f"/api/notes/{note['id']}", json={"version": 1, "body_md": "stale"})
    assert stale.status_code == 409
    assert stale.json()["body_md"] == "first"
    assert client.get(f"/api/notes/{note['id']}").json()["body_md"] == "first"


def test_title_search_puts_prefix_matches_first(client):
    nb = make_notebook(client)
    make_note(client, nb["id"], "Thoughts on POMDPs")
    make_note(client, nb["id"], "POMDP reading list")
    titles = [n["title"] for n in client.get("/api/notes", params={"q": "pomdp"}).json()]
    assert titles == ["POMDP reading list", "Thoughts on POMDPs"]


def test_other_users_cannot_see_or_change_notes(client, as_user):
    as_user("a@example.com")
    nb = make_notebook(client)
    note = make_note(client, nb["id"], "Private")

    as_user("b@example.com")
    assert client.get("/api/notebooks").json() == []
    assert client.get("/api/notes").json() == []
    assert client.get(f"/api/notes/{note['id']}").status_code == 404
    assert client.patch(f"/api/notes/{note['id']}", json={"version": 1, "body_md": "x"}).status_code == 404
    assert client.delete(f"/api/notebooks/{nb['id']}").status_code == 404
    assert client.post("/api/notes", json={"notebook_id": nb["id"]}).status_code == 404


def test_read_only_notebooks_reject_edits(client, db_sessionmaker):
    from app.models import Notebook

    nb = make_notebook(client, "From Notion")
    note = make_note(client, nb["id"], "Page")
    with db_sessionmaker() as s:
        s.get(Notebook, nb["id"]).read_only = True
        s.commit()

    assert client.post("/api/notes", json={"notebook_id": nb["id"]}).status_code == 403
    assert client.patch(f"/api/notes/{note['id']}", json={"version": 1, "body_md": "x"}).status_code == 403
    assert client.delete(f"/api/notes/{note['id']}").status_code == 403
    assert client.get(f"/api/notes/{note['id']}").json()["read_only"] is True


def test_moving_a_note_between_notebooks(client):
    a, b = make_notebook(client, "A"), make_notebook(client, "B")
    note = make_note(client, a["id"])
    moved = client.patch(f"/api/notes/{note['id']}", json={"version": 1, "notebook_id": b["id"]}).json()
    assert moved["notebook_id"] == b["id"]
