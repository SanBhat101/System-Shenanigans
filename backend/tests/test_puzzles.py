import json

from app.content.loader import cases
from app.engines.puzzle_engine import stars
from tests.conftest import auth, guest


def test_each_case_has_one_solution_and_unique_ids():
    for c in cases().values():
        assert len({o.id for o in c.causes}) == len(c.causes)
        assert len({o.id for o in c.fixes}) == len(c.fixes)
        assert len({a.id for a in c.artifacts}) == len(c.artifacts)
        assert sum(1 for a in c.artifacts if a.clue) >= c.par_inspections


def test_stars():
    c = next(iter(cases().values()))
    assert stars(c, 1, c.par_inspections) == 3
    assert stars(c, 1, c.par_inspections + 2) == 2
    assert stars(c, 2, 1) == 2
    assert stars(c, 4, 1) == 1


def test_public_case_never_leaks(client):
    h = auth(guest(client)["access_token"])
    for c in list(cases().values())[:1]:
        body = client.get(f"/api/puzzles/{c.id}", headers=h).json()
        text = json.dumps(body)
        assert body["solution"] is None and body["explanation"] is None
        for a in c.artifacts:
            if a.clue:
                assert a.clue not in text
        assert c.explanation not in text


def test_puzzle_flow_and_unlocks(client):
    h = auth(guest(client)["access_token"])
    listing = client.get("/api/puzzles", headers=h).json()
    assert [x["unlocked"] for x in listing][:2] == [True, False]
    second = listing[1]["id"]
    assert client.get(f"/api/puzzles/{second}", headers=h).status_code == 403

    c = next(iter(cases().values()))
    clue_ids = [a.id for a in c.artifacts if a.clue][: c.par_inspections]
    for aid in clue_ids:
        r = client.post(f"/api/puzzles/{c.id}/inspect", json={"artifact": aid}, headers=h).json()
        assert r["revealed"] and r["prod"]
    assert client.post(f"/api/puzzles/{c.id}/inspect", json={"artifact": "zzz"}, headers=h).status_code == 404
    wrong_cause = next(o.id for o in c.causes if o.id != c.solution_cause)
    r = client.post(f"/api/puzzles/{c.id}/solve", json={"cause": wrong_cause, "fix": c.solution_fix}, headers=h).json()
    assert r["solved"] is False and r["cause_ok"] is False and r["fix_ok"] is True and r["quip"]
    r = client.post(f"/api/puzzles/{c.id}/solve", json={"cause": c.solution_cause, "fix": c.solution_fix}, headers=h).json()
    assert r["solved"] and r["case"]["stars"] == 2 and r["case"]["explanation"]
    assert set(r["new_concepts"]) == set(c.concepts)
    assert client.post(f"/api/puzzles/{c.id}/solve", json={"cause": "x", "fix": "y"}, headers=h).status_code == 409
    assert client.get("/api/puzzles", headers=h).json()[1]["unlocked"] is True

    # replay for three stars keeps the best score
    client.post(f"/api/puzzles/{c.id}/replay", headers=h)
    for aid in clue_ids:
        client.post(f"/api/puzzles/{c.id}/inspect", json={"artifact": aid}, headers=h)
    r = client.post(f"/api/puzzles/{c.id}/solve", json={"cause": c.solution_cause, "fix": c.solution_fix}, headers=h).json()
    assert r["case"]["stars"] == 3 and r["case"]["best_stars"] == 3
    board = client.get("/api/leaderboards/womm/stars", headers=h).json()
    assert board["me"]["score"] == 3

    codex = client.get("/api/codex", headers=h).json()
    got = {x["id"] for x in codex["concepts"] if x["unlocked"]}
    assert set(c.concepts) <= got
    locked = next(x for x in codex["concepts"] if not x["unlocked"])
    assert locked["summary"] is None and locked["detail"] is None
