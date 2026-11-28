import pytest
import random

from app.content.loader import act1, acts
from app.engines import story_engine as se
from app.engines.story_engine import available, choose, new_run, simulate_surge
from tests.conftest import auth, guest

GOOD_PATH = ["modular", "horizontal", "shared_store", "eager", "index", "write_through", "invalidate", "warehouse",
             "queue", "dlq", "idempotency", "rate_limit", "herd_shield"]
BAD_PATH = ["ship_monolith", "profile", "accept_amulet", "denormalize", "replicas", "nightly", "timeouts", "autoscale", "one_more_replica"]


@pytest.mark.parametrize("act_id", ["act1", "act2", "act3"])
def test_every_scene_reachable_and_no_dead_ends(act_id):
    act = acts()[act_id]
    scenes = {s.id: s for s in act.scenes}
    seen, stack = set(), [act.start]
    while stack:
        sid = stack.pop()
        if sid in seen:
            continue
        seen.add(sid)
        s = scenes[sid]
        if s.kind == "boss":
            stack += [s.on_victory, s.on_pyrrhic, s.on_defeat]
        stack += [c.next for c in s.choices]
    assert seen == set(scenes)


def test_some_choice_always_available():
    act = act1()
    scenes = {s.id: s for s in act.scenes}
    stack = [new_run(act)]
    visited = 0
    while stack and visited < 20000:
        run = stack.pop()
        visited += 1
        s = scenes[run.scene_id]
        if s.kind != "dialog":
            continue
        opts = available(s, run.flags)
        assert opts, f"no options at {s.id} with flags {run.flags}"
        stack += [choose(act, run, s.id, c.id) for c in opts]


def _play(path):
    act = act1()
    run = new_run(act)
    for cid in path:
        run = choose(act, run, run.scene_id, cid)
    return run


def test_all_outcomes_reachable():
    assert _play(GOOD_PATH).boss["result"] == "victory"
    assert _play(BAD_PATH).boss["result"] == "defeat"
    mid = ["ship_monolith", "vertical", "eager", "index", "cache_aside", "eventual", "nightly", "batch", "blocklist", "prewarm"]
    assert _play(mid).boss["result"] == "pyrrhic"


def test_herd_shield_matters_at_midnight():
    arch = {"app": 2, "lb": 1, "db": 1, "cache": 1}
    base = ["cache", "cache_aside", "db_index", "rate_limit"]
    naked = simulate_surge(arch, base)["waves"][3]
    shielded = simulate_surge(arch, base + ["herd_shield"])["waves"][3]
    assert naked["served"] < shielded["served"]
    assert naked["util"]["db"] > shielded["util"]["db"]


def test_effects_stay_in_bounds():
    for s in [s for a in acts().values() for s in a.scenes]:
        for c in s.choices:
            assert all(-30 <= v <= 30 for v in c.effects.values()), (s.id, c.id)


def test_story_api_flow(client):
    h = auth(guest(client)["access_token"])
    v = client.get("/api/story", headers=h).json()
    assert v["scene"]["id"] == "s01_cold_start"
    assert "outcome" not in v["scene"]["choices"][0] and "effects" not in v["scene"]["choices"][0]
    assert client.post("/api/story/choose", json={"scene_id": "s02_first_wave", "choice_id": "vertical"}, headers=h).status_code == 409
    assert client.post("/api/story/choose", json={"scene_id": "s01_cold_start", "choice_id": "nope"}, headers=h).status_code == 409
    for cid in GOOD_PATH:
        r = client.post("/api/story/choose", json={"scene_id": v["scene"]["id"], "choice_id": cid}, headers=h)
        assert r.status_code == 200, r.text
        v = r.json()["view"]
    assert v["scene"]["kind"] == "boss" and v["boss"]["result"] == "victory" and len(v["boss"]["waves"]) == 8
    r = client.post("/api/story/resolve", headers=h).json()
    assert r["view"]["scene"]["id"] == "end_victory"
    assert "{weakest}" not in " ".join(ln["text"] for ln in r["view"]["scene"]["cliffhanger"])
    assert r["view"]["health"] > 0
    board = client.get("/api/leaderboards/bottleneck/health", headers=h).json()
    assert board["me"]["rank"] >= 1
    assert client.post("/api/story/restart", headers=h).json()["scene"]["id"] == "s01_cold_start"
    assert client.get("/api/me/summary", headers=h).json()["bottleneck"]["runs_completed"] == 1


GOOD_2 = ["shard", "ring", "salt", "active_active", "crdt", "fencing", "cqrs", "outbox", "saga", "breakers", "game_day"]
BAD_2 = ["big_db2", "throttle", "active_active", "lww", "naive", "scatter", "dual", "hope", "big_pools", "rest"]
GOOD_3 = ["tracing", "slo", "hedging", "replay", "flags", "cells", "priority", "ownership", "final_game_day"]
BAD_3 = ["dashboards", "mandate", "nightly_restart", "big_bang", "ship_it", "one_big", "queue_all", "free", "reserve"]


def _smart(act, run):
    """Target the narrowest tier with the strongest move left."""
    b = run.boss
    target = max(b["preview"], key=lambda t: b["preview"][t])
    order = ["cells", "shed", "reserve", "degrade", "scale", "hold"]
    tid = next(t for t in order if b["uses"].get(t, 0) > 0)
    return se.final_move(act, run, tid, target)


def _saga(paths):
    A = acts()
    act, run, results = A["act1"], new_run(A["act1"]), []
    for i, path in enumerate(paths):
        for cid in path:
            run = choose(act, run, run.scene_id, cid)
        while run.boss.get("result") is None:
            run = _smart(act, run)
        results.append(run.boss["result"])
        run = se.resolve_boss(act, run)
        if i < len(paths) - 1:
            act = A[act.next_act]
            run = se.carry_into(run, act)
    return results, run


def test_saga_outcomes_follow_the_architecture():
    assert _saga([GOOD_PATH, GOOD_2, GOOD_3])[0] == ["victory"] * 3
    assert _saga([BAD_PATH, BAD_2, BAD_3])[0] == ["defeat"] * 3


def test_random_sagas_never_dead_end():
    from scripts.story_balance import greedy, random_saga

    rng = random.Random(11)
    seen = set()
    for _ in range(300):
        res, run = random_saga(rng, greedy)
        assert len(res) == 3
        seen.update(res)
        assert acts()[run.act].scenes and run.scene_id.startswith("a3_end_")
    assert seen == {"victory", "pyrrhic", "defeat"}


def test_carry_over_keeps_architecture_and_records_result():
    _, run = _saga([GOOD_PATH])
    nxt = se.carry_into(run, acts()["act2"])
    assert nxt.architecture == run.architecture and "act1_victory" in nxt.flags and nxt.history == []


def test_partition_choices_matter():
    arch = {"app": 2, "lb": 1, "db": 1, "region": 1, "shard": 4}
    base = ["sharding", "shard_ring", "salted_keys", "active_active", "outbox", "saga", "breakers", "idempotent"]
    crdt = se.simulate_partition(arch, base + ["crdt", "fencing"])
    lww = se.simulate_partition(arch, base + ["lww", "naive_failover"])
    assert crdt["avg_integrity"] > lww["avg_integrity"]
    assert crdt["score"] > lww["score"]


def test_final_boss_hides_cause_without_tracing():
    act = acts()["act3"]
    boss = se.final_start(act, {"app": 1, "db": 1}, [], {"morale": 50, "maintainability": 50})
    pub = se.public_boss(boss)
    assert "cap" not in pub and sum(v is not None for v in pub["preview"].values()) == 1
    traced = se.final_start(act, {"app": 1, "db": 1}, ["tracing"], {"morale": 50, "maintainability": 50})
    assert se.public_boss(traced)["cap"] and all(v is not None for v in se.public_boss(traced)["preview"].values())
    assert set(boss["uses"]) == {"hold", "scale"}  # nothing else unlocked by flags


def test_saga_api_flow(client):
    h = auth(guest(client)["access_token"])
    v = client.get("/api/story", headers=h).json()
    for cid in GOOD_PATH:
        v = client.post("/api/story/choose", json={"scene_id": v["scene"]["id"], "choice_id": cid}, headers=h).json()["view"]
    assert client.post("/api/story/next-act", headers=h).status_code == 409  # must finish the battle first
    v = client.post("/api/story/resolve", headers=h).json()["view"]
    assert v["act"]["next"]["id"] == "act2"
    v = client.post("/api/story/next-act", headers=h).json()
    assert v["act"]["id"] == "act2" and v["scene"]["id"] == "a2_s01_aftermath" and v["architecture"].get("queue") == 1
    assert [a["reached"] for a in v["acts"]] == [True, True, False]
    for cid in GOOD_2:
        v = client.post("/api/story/choose", json={"scene_id": v["scene"]["id"], "choice_id": cid}, headers=h).json()["view"]
    assert v["boss"]["boss"] == "split_brain" and len(v["boss"]["phases"]) == 6
    v = client.post("/api/story/resolve", headers=h).json()["view"]
    v = client.post("/api/story/next-act", headers=h).json()
    for cid in GOOD_3:
        v = client.post("/api/story/choose", json={"scene_id": v["scene"]["id"], "choice_id": cid}, headers=h).json()["view"]
    assert v["boss"]["boss"] == "big_bottleneck" and v["boss"]["result"] is None
    assert client.post("/api/story/resolve", headers=h).status_code == 409  # fight first
    assert client.post("/api/story/move", json={"tactic": "reserve", "target": "db"}, headers=h).status_code == 409  # not unlocked
    assert client.post("/api/story/move", json={"tactic": "scale"}, headers=h).status_code == 409  # needs a target
    for _ in range(4):
        b = v["boss"]
        target = max(b["preview"], key=lambda t: b["preview"][t])
        tid = next(t for t in ["cells", "shed", "degrade", "scale", "hold"] if b["uses"].get(t, 0) > 0)
        r = client.post("/api/story/move", json={"tactic": tid, "target": target}, headers=h)
        assert r.status_code == 200, r.text
        v = r.json()
    assert v["boss"]["result"] == "victory"
    v = client.post("/api/story/resolve", headers=h).json()["view"]
    assert v["scene"]["id"] == "a3_end_victory" and v["act"]["next"] is None
    assert "{weakest}" not in " ".join(ln["text"] for ln in v["scene"]["cliffhanger"])
    assert client.get("/api/leaderboards/bottleneck/health_act3", headers=h).json()["me"]["rank"] >= 1
    v = client.post("/api/story/restart", json={"act": "act2"}, headers=h).json()
    assert v["scene"]["id"] == "a2_s01_aftermath" and v["architecture"].get("queue") == 1 and "act1_victory" in v.get("flags", ["act1_victory"])
