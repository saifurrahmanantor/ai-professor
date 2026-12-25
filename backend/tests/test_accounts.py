import json
import time

import pytest

pytestmark = pytest.mark.usefixtures("database")
W = "2026-12-21"


def push(api, h, cursor=0, *changes):
    r = api.post("/api/sync", headers=h, json={"cursor": cursor, "changes": [
        {"kind": "note", "id": i, "data": d, "updated_at": t, "deleted": x} for i, d, t, x in changes]})
    assert r.status_code == 200, r.text
    return r.json()


def test_two_devices(api, auth):
    h = auth("sync1")
    a = push(api, h, 0, ("n1", {"t": "one"}, 100, False), ("n2", {"t": "two"}, 100, False))
    assert push(api, h, a["cursor"])["changes"] == []
    # An older write from another device loses, a newer one wins.
    push(api, h, 0, ("n1", {"t": "old"}, 50, False), ("n2", {"t": "new"}, 200, False))
    got = {c["id"]: c["data"]["t"] for c in push(api, h, 0)["changes"]}
    assert got == {"n1": "one", "n2": "new"}
    d = push(api, h, a["cursor"], ("n1", {}, 300, True))
    assert {(c["id"], c["deleted"]) for c in d["changes"]} == {("n1", True), ("n2", False)}


def test_people_are_separate(api, auth):
    push(api, auth("p1"), 0, ("secret", {"t": "mine"}, 1, False))
    assert push(api, auth("p2"), 0)["changes"] == []
    assert api.post("/api/sync", json={}).status_code == 401


def test_odd_text_and_future_clock(api, auth):
    h = auth("odd")
    change = {"kind": "note", "id": "a", "data": {"t": "বাংলা 😀 \x00 \ud83d"}, "updated_at": int(time.time() * 1000) + 10**10}
    raw = json.dumps({"changes": [change]})  # escapes the broken half character, as a browser does
    assert api.post("/api/sync", headers={**h, "Content-Type": "application/json"}, content=raw).status_code == 200
    got = push(api, h, 0)["changes"][0]
    assert got["data"]["t"] == "বাংলা 😀  " and got["updated_at"] < time.time() * 1000 + 61_000


def test_paging_never_skips(api, auth):
    h = auth("pages")
    for r in range(3):
        push(api, h, 0, *[(f"i{r}-{k}", {}, 1, False) for k in range(290)])
    seen, cursor = set(), 0
    while True:
        p = push(api, h, cursor)
        seen |= {c["id"] for c in p["changes"]}
        cursor = p["cursor"]
        if not p["more"]:
            break
    assert len(seen) == 870


def test_documents(api, auth):
    h = auth("docs")
    assert api.put("/api/documents/d1", headers=h, json={"pages": ["one", "দুই"]}).status_code == 204
    assert api.get("/api/documents/d1", headers=h).json() == {"pages": ["one", "দুই"]}
    assert api.get("/api/documents/d1", headers=auth("other")).status_code == 404
    api.post("/api/sync", headers=h, json={"changes": [{"kind": "doc", "id": "d1", "data": {}, "updated_at": 5, "deleted": True}]})
    assert api.get("/api/documents/d1", headers=h).status_code == 404


def test_groups(api, auth):
    a, b, c = auth("ga"), auth("gb"), auth("gc")
    g = api.post("/api/groups", headers=a, json={"name": "Analysis", "member": "Ana"}).json()
    u = f"/api/groups/{g['id']}"
    assert api.get(u, headers=b, params={"week": W}).status_code == 404
    assert api.post("/api/groups/join", headers=b, json={"code": "WRONG", "member": "Bo"}).status_code == 404
    code = g["code"][:4].lower() + "-" + g["code"][4:]
    assert api.post("/api/groups/join", headers=b, json={"code": code, "member": "Bo"}).json()["members"] == 2
    api.put(f"{u}/score", headers=b, json={"xp": 40, "week": W, "member": "Bo"})
    assert api.post(f"{u}/messages", headers=b, json={"body": "What is a derivative?", "ask": True}).status_code == 201
    f = api.get(u, headers=a, params={"week": W}).json()
    assert [(m["name"], m["from_ai"], m["mine"]) for m in f["messages"]] == [("Bo", False, False), ("Professor", True, None)]
    assert f["board"][0] == {"name": "Bo", "xp": 40, "me": False}
    assert api.get(u, headers=a, params={"week": "2026-12-28"}).json()["board"][0]["xp"] == 0
    assert api.post(f"{u}/messages", headers=c, json={"body": "hi"}).status_code == 404
    last = f["messages"][-1]["id"]
    assert api.get(u, headers=a, params={"week": W, "after": last}).json()["messages"] == []
    api.delete(f"{u}/me", headers=a)
    assert api.get(u, headers=a, params={"week": W}).status_code == 404
    api.delete(f"{u}/me", headers=b)
    assert api.post("/api/groups/join", headers=c, json={"code": code, "member": "Cy"}).status_code == 404


def test_delete_account(api, auth):
    h = auth("gone")
    push(api, h, 0, ("x", {}, 1, False))
    api.post("/api/groups", headers=h, json={"name": "Solo", "member": "G"})
    assert api.delete("/api/account", headers=h).status_code == 204
    assert push(api, h, 0)["changes"] == [] and api.get("/api/groups", headers=h).json() == []


def test_daily_limit_is_stored(api, auth, monkeypatch):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "ai_per_day", 1)
    hi = {"task": "chat", "messages": [{"role": "user", "content": "hi"}]}
    assert [api.post("/api/ai", json=hi, headers=auth("cap")).status_code for _ in range(2)] == [200, 429]
