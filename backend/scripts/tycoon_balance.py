"""Greedy bot playthrough to sanity-check pacing. Usage: tycoon_balance.py [minutes] [seed]"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.content.loader import tycoon  # noqa: E402
from app.engines.tycoon_sim import TycoonError, apply, component_cost, legacy_units, new_state, replatform_gain, step  # noqa: E402


def provider(c, s, res):
    """Cheapest current-era component per unit of `res`."""
    opts = [x for x in c.components if x.era == s["era"] and res in x.provides]
    return min(opts, key=lambda x: component_cost(c, s, x.id) / x.provides[res]).id


def tryact(c, s, a):
    try:
        return apply(c, s, a)[0], True
    except TycoonError:
        return s, False


def bot(minutes=60, seed=7, every=5):
    c = tycoon()
    s = new_state(c, seed)
    marks = {}
    for t in range(minutes * 60):
        step(c, s)
        d = s["last"]
        s, ok = tryact(c, s, {"type": "unlock_era"})
        if ok:
            marks[f"era{s['era']}"] = t
        # keep 25% headroom on every resource, cheapest gap first
        tu = c.tuning
        need = {"compute": tu["need_compute"], "memory": tu["need_memory"], "bandwidth": tu["need_bandwidth"]}
        gaps = [r for r in need if d["capacity"][r] < d["demand"] * need[r] * 1.25]
        if d["capacity"]["storage"] < d["storage_need"] * 1.25:
            gaps.append("storage")
        for r in gaps:
            s, _ = tryact(c, s, {"type": "buy", "id": provider(c, s, r)})
        for up in c.upgrades:
            if up.era <= s["era"]:
                s, _ = tryact(c, s, {"type": "upgrade", "id": up.id})
        if legacy_units(c, s) and s["migration"] is None:
            s, ok = tryact(c, s, {"type": "migrate", "id": "strangler_fig"})
            if ok and "migrate" not in marks:
                marks["migrate"] = t
        for x in list(s["incidents"]):
            if not x["mitigated"]:
                s, _ = tryact(c, s, {"type": "resolve", "id": x["id"]})
        if s["debt"] > 20:
            s, _ = tryact(c, s, {"type": "refactor"})
        if s["engineers"] < 2 + s["era"] * 3 and s["credits"] > 300:
            s, _ = tryact(c, s, {"type": "hire"})
        if replatform_gain(c, s) and "replatform" not in marks:
            marks["replatform"] = t
        if t % (60 * every) == 0:
            print(f"{t//60:3d}m era{s['era']} users={s['users']:.3g} rps={d['served']:.3g}/{d['demand']:.3g} cr={s['credits']:.3g} life={s['lifetime']:.3g} trust={s['trust']:.0f} debt={s['debt']:.1f} bn={d['bottleneck']} inc={[i['id'] for i in s['incidents']]}")
    print("marks (s):", marks)


if __name__ == "__main__":
    bot(*(int(a) for a in sys.argv[1:]))
