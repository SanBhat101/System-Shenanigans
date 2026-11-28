"""Enumerate every path through Act I and report how often each surge outcome happens."""

import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.content.loader import act1  # noqa: E402
from app.engines.story_engine import available, choose, new_run  # noqa: E402


def walk():
    act = act1()
    scenes = {s.id: s for s in act.scenes}
    stack = [new_run(act)]
    while stack:
        run = stack.pop()
        s = scenes[run.scene_id]
        if s.kind == "boss":
            yield run
            continue
        for c in available(s, run.flags):
            stack.append(choose(act, run, s.id, c.id))


def act1_report():
    res, weak, n = Counter(), Counter(), 0
    best = worst = None
    for r in walk():
        n += 1
        res[r.boss["result"]] += 1
        weak[r.boss["weakest"]] += 1
        a = r.boss["avg_served"]
        if best is None or a > best[0]:
            best = (a, [h["choice"] for h in r.history])
        if worst is None or a < worst[0]:
            worst = (a, [h["choice"] for h in r.history])
    print(n, "paths", dict(res), dict(weak))
    print("best", best)
    print("worst", worst)


if __name__ == "__main__" and len(sys.argv) == 1:
    act1_report()


# ---------------- Acts II and III: random playthroughs ----------------


def random_saga(rng, policy):
    """Play all three acts with random choices. Returns the boss result of each act."""
    from app.content.loader import acts
    from app.engines.story_engine import FINAL_TIERS, carry_into, final_move, resolve_boss

    A = acts()
    act = A["act1"]
    run = new_run(act)
    results = []
    while True:
        scenes = {s.id: s for s in act.scenes}
        s = scenes[run.scene_id]
        if s.kind == "dialog":
            c = rng.choice(available(s, run.flags))
            run = choose(act, run, s.id, c.id)
            continue
        if s.kind == "boss":
            while run.boss.get("result") is None:
                run = policy(act, run)
            results.append(run.boss["result"])
            run = resolve_boss(act, run)
            continue
        if not act.next_act:
            return results, run
        act = A[act.next_act]
        run = carry_into(run, act)


def greedy(act, run):
    """Best single-round move, targeting what the player can see (the true narrowest tier only with tracing)."""
    from app.engines.story_engine import final_move

    b = run.boss
    seen = b["preview"]
    target = max(seen, key=lambda t: seen[t]) if b["traced"] else "app"
    best = None
    for tid, left in b["uses"].items():
        if left <= 0:
            continue
        nxt = final_move(act, run, tid, target)
        served = nxt.boss["log"][-1]["served"]
        # prefer spending one-shot moves when they matter; keep 'hold' as the fallback
        key = (served, tid != "hold", -left)
        if best is None or key > best[0]:
            best = (key, nxt)
    return best[1]


def saga_report(n=4000, seed=1):
    import random
    rng = random.Random(seed)
    tally = [Counter(), Counter(), Counter()]
    for _ in range(n):
        res, _ = random_saga(rng, greedy)
        for i, r in enumerate(res):
            tally[i][r] += 1
    for i, t in enumerate(tally):
        print(f"act{i + 1}", {k: f"{100 * v / n:.0f}%" for k, v in sorted(t.items())})


if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "saga":
    saga_report(int(sys.argv[2]) if len(sys.argv) > 2 else 4000)
