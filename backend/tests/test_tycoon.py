import json
from datetime import timedelta

import pytest

from app.content.loader import ROOT, tycoon
from app.engines.tycoon_sim import TycoonError, advance, apply, grown, new_state, rand, step
from tests.conftest import auth, guest

GOLDEN = json.loads((ROOT / "tycoon" / "golden.json").read_text())



@pytest.mark.parametrize("g", GOLDEN, ids=[g["name"] for g in GOLDEN])
def test_golden_replay(g):
    """The sim must reproduce the recorded runs exactly (guards against accidental balance/logic drift)."""
    c = tycoon()
    s = new_state(c, g["seed"], g.get("insight", 0), g.get("prestige", 0))
    actions = list(g["actions"])
    for cp in g["checkpoints"]:
        while actions and actions[0][0] <= cp["t"]:
            t, a = actions.pop(0)
            s = advance(c, s, t)
            s, _ = apply(c, s, a)
        s = advance(c, s, cp["t"])
        assert s == cp, f"diverged at t={cp['t']}"


def test_rng_is_mulberry32():
    s = {"rng": 1}
    # reference values from the JS implementation of mulberry32(1)
    assert [f"{rand(s):.10f}" for _ in range(3)] == ["0.6270739406", "0.0027357212", "0.5274470400"]


def test_growth_and_purchases():
    c = tycoon()
    assert grown(10, 1.15, 0) == 10 and grown(10, 1.15, 2) == pytest.approx(13.225)
    s = new_state(c, 5)
    s2, _ = apply(c, s, {"type": "buy", "id": "tower_pc"})
    assert s2["components"]["tower_pc"] == 2 and s2["credits"] == s["credits"] - 17.25  # you already own one
    with pytest.raises(TycoonError):
        apply(c, s2, {"type": "buy", "id": "tower_pc"})  # 19.84 > 12.75 left
    with pytest.raises(TycoonError):
        apply(c, s, {"type": "buy", "id": "rack_server"})  # era 2
    with pytest.raises(TycoonError):
        apply(c, s, {"type": "unlock_era"})
    with pytest.raises(TycoonError):
        apply(c, s, {"type": "migrate", "id": "canary"})
    with pytest.raises(TycoonError):
        apply(c, s, {"type": "replatform"})


def test_incident_mitigation_and_unleash():
    c = tycoon()
    s = new_state(c, 3)
    s["upgrades"] = {u.id: 1 for u in c.upgrades}
    s, concepts = apply(c, s, {"type": "unleash"})
    assert s["chaos_xp"] == 1 and "chaos_engineering" in concepts
    assert s["incidents"][0]["mitigated"]
    with pytest.raises(TycoonError):
        apply(c, s, {"type": "unleash"})  # cooldown


def test_step_is_deterministic():
    c = tycoon()
    a, b = new_state(c, 77), new_state(c, 77)
    for _ in range(500):
        step(c, a)
    b = advance(c, b, 500)
    assert a == b


def test_tycoon_api(client):
    h = auth(guest(client)["access_token"])
    r = client.get("/api/tycoon", headers=h).json()
    assert r["state"]["t"] == 0 and r["content"]["components"]
    assert client.post("/api/tycoon/action", json={"at": 0, "action": {"type": "buy", "id": "tower_pc"}}, headers=h).status_code == 200
    assert client.post("/api/tycoon/action", json={"at": 0, "action": {"type": "buy", "id": "tower_pc"}}, headers=h).status_code == 400
    assert client.post("/api/tycoon/action", json={"at": 999, "action": {"type": "hire"}}, headers=h).status_code == 409
    assert client.post("/api/tycoon/action", json={"at": 0, "action": {"type": "bogus"}}, headers=h).status_code == 400


async def _age_save(user_id, seconds):
    from app.db import SessionLocal
    from app.models import TycoonSave

    async with SessionLocal() as s:
        save = await s.get(TycoonSave, user_id)
        save.epoch = save.epoch - timedelta(seconds=seconds)
        await s.commit()


def test_offline_progress_is_capped(client):
    import asyncio
    import uuid

    g = guest(client)
    h = auth(g["access_token"])
    client.get("/api/tycoon", headers=h)
    asyncio.run(_age_save(uuid.UUID(g["user"]["id"]), 10 * 3600))
    r = client.get("/api/tycoon", headers=h).json()
    cap = int(tycoon().tuning["offline_cap"])
    assert r["offline_seconds"] == cap and r["state"]["t"] == cap
    # the clock was moved so the next action at the cap tick is accepted
    assert client.post("/api/tycoon/sync", json={"at": cap}, headers=h).status_code == 200
