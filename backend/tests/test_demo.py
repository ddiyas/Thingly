from app.demo.notes import NOTES, PLANTED


def test_planted_pairs_refer_to_real_notes_in_different_notebooks():
    notebook_of = {title: nb for nb, title, _, _ in NOTES}
    for a, b, _ in PLANTED:
        assert a in notebook_of and b in notebook_of
        assert notebook_of[a] != notebook_of[b]


def test_load_and_remove_demo(client):
    client.post("/api/notebooks", json={"name": "Personal"})
    assert client.post("/api/demo/load").json() == {"notes": len(NOTES), "notebooks": 4}
    names = [nb["name"] for nb in client.get("/api/notebooks").json()]
    assert names == ["Personal", "Personal (demo)", "Research", "Ideas", "Academics"]
    assert client.get("/api/demo").json() == {"loaded": True}

    client.post("/api/index/run")
    assert client.get("/api/search", params={"q": "forgetting curve"}).json()
    assert client.get("/api/insights/count").json()["new"] > 0

    client.delete("/api/demo")
    assert [nb["name"] for nb in client.get("/api/notebooks").json()] == ["Personal"]
    assert client.get("/api/search", params={"q": "forgetting curve"}).json() == []
