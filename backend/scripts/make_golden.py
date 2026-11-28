"""Write app/content/tycoon/golden.json: scripted runs the Python and TypeScript sims must agree on."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.content.loader import tycoon  # noqa: E402
from app.engines.tycoon_sim import TycoonError, advance, apply, component_cost, new_state  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "app" / "content" / "tycoon" / "golden.json"

SCRIPTS = [
    {"name": "garage-basics", "seed": 1, "until": 600, "actions": [
        [10, {"type": "buy", "id": "tower_pc"}], [20, {"type": "buy", "id": "ram_kit"}], [40, {"type": "buy", "id": "dsl_line"}],
        [60, {"type": "upgrade", "id": "marketing"}], [90, {"type": "buy", "id": "usb_disk"}], [120, {"type": "hire"}],
        [200, {"type": "unleash"}], [250, {"type": "buy", "id": "tower_pc"}], [300, {"type": "upgrade", "id": "health_checks"}],
        [400, {"type": "refactor"}], [450, {"type": "buy", "id": "tower_pc"}]]},
    {"name": "chaos-heavy", "seed": 424242, "until": 900, "actions": [
        [5, {"type": "buy", "id": "tower_pc"}], [15, {"type": "buy", "id": "ram_kit"}], [30, {"type": "buy", "id": "dsl_line"}],
        [130, {"type": "unleash"}], [260, {"type": "unleash"}], [390, {"type": "unleash"}], [520, {"type": "unleash"}]]},
    {"name": "era-two-migration", "seed": 99, "until": 2400, "auto": True, "actions": []},
    # A veteran (high insight) climbing through cloud, containers, serverless and edge.
    {"name": "cloud-to-edge", "seed": 2026, "insight": 60, "prestige": 3, "until": 4200, "auto": True, "actions": []},
]


def provider(c, s, res):
    opts = [x for x in c.components if x.era == s["era"] and res in x.provides]
    return min(opts, key=lambda x: component_cost(c, s, x.id) / x.provides[res]).id


def run(script: dict) -> dict:
    c = tycoon()
    s = new_state(c, script["seed"], script.get("insight", 0), script.get("prestige", 0))
    checkpoints, applied = [], []
    acts = list(script["actions"])
    if script.get("auto"):
        # Deterministic scripted macro: buy the bottleneck every 2s; unlock, upgrade and migrate every 20s.
        veteran = script.get("insight", 0) > 0
        for t in range(1, script["until"] + 1):
            s = advance(c, s, t)
            cands = []
            if t % 2 == 0:
                b = s["last"]["bottleneck"]
                cands.append({"type": "buy", "id": provider(c, s, "compute" if b == "demand" else b)})
            if t % 20 == 0:
                cands += [{"type": "unlock_era"}, {"type": "upgrade", "id": "marketing"}, {"type": "migrate", "id": "strangler_fig" if veteran else "canary"}, {"type": "hire"}]
                if veteran:
                    cands += [{"type": "upgrade", "id": u.id} for u in c.upgrades if u.era == s["era"]]
            if veteran and t % 150 == 0:
                cands.append({"type": "unleash"})
            for a in cands:
                try:
                    s, _ = apply(c, s, a)
                    applied.append([t, a])
                except TycoonError:
                    pass
            if t % 300 == 0:
                checkpoints.append(s)
        return {**{k: script[k] for k in ("name", "seed", "insight", "prestige") if k in script}, "until": script["until"], "actions": applied, "checkpoints": checkpoints}
    for t, a in acts:
        s = advance(c, s, t)
        try:
            s, _ = apply(c, s, a)
            applied.append([t, a])
        except TycoonError:
            pass
        checkpoints.append(s)
    s = advance(c, s, script["until"])
    checkpoints.append(s)
    return {"name": script["name"], "seed": script["seed"], "until": script["until"], "actions": applied, "checkpoints": checkpoints}


if __name__ == "__main__":
    out = [run(sc) for sc in SCRIPTS]
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    for o in out:
        last = o["checkpoints"][-1]
        print(o["name"], len(o["actions"]), "actions; era", last["era"], "credits", last["credits"], "log", len(last["log"]))
