"""Chaos Monkey Inc.: deterministic idle simulation.

`frontend/src/sim/tycoonSim.ts` is a line-for-line port. Rules that keep the two identical:
- the sim advances in whole 1-second steps;
- randomness comes only from mulberry32 seeded by state["rng"];
- floats are rounded to 6 decimals with r6() at the end of each step and action;
- never iterate a state dict (JSONB reorders keys): iterate content lists and look ids up;
- no pow/exp/log: growth costs are repeated multiplication.
Shared fixtures in app/content/tycoon/golden.json are asserted by pytest and vitest.
"""

import math
from copy import deepcopy

from app.content.schemas import BONUS_KEYS, INCIDENT_KEYS, TycoonContent

RESOURCES = ("compute", "memory", "storage", "bandwidth")
LOG_MAX = 30


class TycoonError(ValueError):
    pass


def r6(x: float) -> float:
    return math.floor(x * 1e6 + 0.5) / 1e6


def rand(s: dict) -> float:
    """mulberry32. Mutates s['rng']."""
    a = (s["rng"] + 0x6D2B79F5) & 0xFFFFFFFF
    s["rng"] = a
    t = ((a ^ (a >> 15)) * (1 | a)) & 0xFFFFFFFF
    t = ((t + (((t ^ (t >> 7)) * (61 | t)) & 0xFFFFFFFF)) & 0xFFFFFFFF) ^ t
    return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296


def grown(base: float, growth: float, n: int) -> float:
    c = base
    for _ in range(n):
        c = c * growth
    return r6(c)


def new_state(c: TycoonContent, seed: int, insight: int = 0, prestige: int = 0, best_rps: float = 0.0) -> dict:
    tu = c.tuning
    return {
        "t": 0,
        "rng": seed & 0xFFFFFFFF,
        "credits": tu["start_credits"],
        "lifetime": 0.0,
        "users": tu["start_users"],
        "trust": tu["start_trust"],
        "debt": 0.0,
        "eng_hours": 0.0,
        "engineers": 1,
        "era": 1,
        "components": {"tower_pc": 1, "dsl_line": 1},
        "upgrades": {},
        "incidents": [],
        "migration": None,
        "insight": insight,
        "prestige": prestige,
        "chaos_xp": 0,
        "unleash_ready_at": 0,
        "peak_rps": 0.0,
        "best_rps": best_rps,
        "last": None,
        "log": [],
    }


def _log(s: dict, e: str, id: str | None = None, v: float | None = None) -> None:
    entry: dict = {"t": s["t"], "e": e}
    if id is not None:
        entry["id"] = id
    if v is not None:
        entry["v"] = v
    s["log"].append(entry)
    if len(s["log"]) > LOG_MAX:
        s["log"] = s["log"][-LOG_MAX:]


def _lvl(s: dict, up: str) -> int:
    return s["upgrades"].get(up, 0)


def _count(s: dict, comp: str) -> int:
    return s["components"].get(comp, 0)


def legacy_units(c: TycoonContent, s: dict) -> int:
    return sum(_count(s, comp.id) for comp in c.components if comp.era < s["era"])


def _incident(c: TycoonContent, id: str):
    for i in c.incidents:
        if i.id == id:
            return i
    raise TycoonError("Unknown incident.")


def _start_incident(c: TycoonContent, s: dict, id: str) -> bool:
    if any(x["id"] == id for x in s["incidents"]):
        return False
    inc = _incident(c, id)
    mitigated = _lvl(s, inc.mitigated_by) > 0 and inc.id != "migration_outage"
    dur = inc.mitigated_duration if mitigated else inc.duration
    if _lvl(s, "monitoring") > 0:
        dur = math.floor(dur * 0.75 + 0.5)
    s["incidents"].append({"id": id, "ends_at": s["t"] + max(1, dur), "mitigated": mitigated})
    _log(s, "incident", id)
    return True


def _mults(c: TycoonContent, s: dict) -> dict:
    m = {k: 1.0 for k in INCIDENT_KEYS}
    for x in s["incidents"]:
        inc = _incident(c, x["id"])
        eff = inc.mitigated_effect if x["mitigated"] else inc.effect
        for k in INCIDENT_KEYS:
            if k in eff:
                m[k] = m[k] * eff[k]
    return m


def bonuses(c: TycoonContent, s: dict) -> dict:
    """Permanent multipliers from installed upgrades: (1 + v*level) per bonus key."""
    b = {k: 1.0 for k in BONUS_KEYS}
    for up in c.upgrades:
        lvl = _lvl(s, up.id)
        if lvl == 0:
            continue
        for k in BONUS_KEYS:
            if k in up.bonus:
                b[k] = b[k] * (1 + up.bonus[k] * lvl)
    return b


def chaos_pool(c: TycoonContent, s: dict) -> list:
    return [i for i in c.incidents if i.random and i.era <= s["era"]]


def derive(c: TycoonContent, s: dict) -> dict:
    """Capacities, demand and money flow for the current state. Pure."""
    tu = c.tuning
    cap = {"compute": 0.0, "memory": 0.0, "storage": 0.0, "bandwidth": 0.0}
    upkeep = 0.0
    mig = s["migration"]
    for comp in c.components:
        n = _count(s, comp.id)
        if n == 0:
            continue
        legacy = comp.era < s["era"]
        eff = tu["legacy_efficiency"] if legacy else 1.0
        for r in RESOURCES:
            if r in comp.provides:
                cap[r] = cap[r] + comp.provides[r] * n * eff
        upkeep = upkeep + comp.upkeep * n * (tu["legacy_upkeep"] if legacy else 1.0)
    m = _mults(c, s)
    b = bonuses(c, s)
    for r in RESOURCES:
        cap[r] = cap[r] * m[r] * b[r]
    upkeep = upkeep + s["engineers"] * tu["engineer_salary"]
    upkeep = upkeep * (1 + s["debt"] / 200) * m["upkeep"] * b["upkeep"]
    if mig is not None:
        upkeep = upkeep * next(x.upkeep_mult for x in c.migrations if x.id == mig["id"])

    need_c = tu["need_compute"] * (0.7 if _lvl(s, "caching_layer") else 1.0)
    need_m = tu["need_memory"] * (1.15 if _lvl(s, "caching_layer") else 1.0)
    demand = s["users"] * tu["rps_per_user"] * m["demand"]
    storage_need = s["users"] * tu["storage_per_user"]
    storage_ratio = min(1.0, cap["storage"] / storage_need) if storage_need > 0 else 1.0
    lc = cap["compute"] / need_c
    lm = cap["memory"] / need_m
    lb = cap["bandwidth"] / tu["need_bandwidth"]
    capacity = min(lc, lm, lb)
    ls = demand * storage_ratio  # storage full: that share of requests fails
    bottleneck = "demand"
    if min(capacity, ls) < demand:
        if ls < capacity:
            bottleneck = "storage"
        elif lc <= lm and lc <= lb:
            bottleneck = "compute"
        elif lm <= lb:
            bottleneck = "memory"
        else:
            bottleneck = "bandwidth"
    served = min(demand, capacity, ls) * m["served"]
    ratio = served / demand if demand > 0 else 1.0
    revenue = (
        served
        * tu["revenue_per_req"]
        * (1 + 0.25 * _lvl(s, "premium_tier"))
        * (1 + tu["insight_revenue"] * s["insight"])
        * (1 + tu["chaos_xp_bonus"] * min(s["chaos_xp"], tu["chaos_xp_cap"]))
        * m["revenue"]
        * b["revenue"]
    )
    return {
        "capacity": {r: r6(cap[r]) for r in RESOURCES},
        "storage_need": r6(storage_need),
        "capacity_rps": r6(capacity),
        "demand": r6(demand),
        "served": r6(served),
        "ratio": r6(ratio),
        "bottleneck": bottleneck,
        "revenue": r6(revenue),
        "upkeep": r6(upkeep),
    }


def _round_state(s: dict) -> None:
    for k in ("credits", "lifetime", "users", "trust", "debt", "eng_hours", "peak_rps", "best_rps"):
        s[k] = r6(s[k])


def step(c: TycoonContent, s: dict) -> None:
    """Advance exactly one second. Mutates s."""
    tu = c.tuning
    s["t"] = s["t"] + 1
    t = s["t"]

    # 1. expire incidents
    kept = []
    for x in s["incidents"]:
        if x["ends_at"] <= t:
            _log(s, "recovered", x["id"])
        else:
            kept.append(x)
    s["incidents"] = kept

    # 2. chaos happens
    if t >= tu["incident_grace"]:
        p = tu["incident_rate"] * (1 + s["debt"] / 100)
        if rand(s) < p:
            pool = chaos_pool(c, s)
            pick = pool[math.floor(rand(s) * len(pool))]
            _start_incident(c, s, pick.id)

    # 3. serve traffic
    d = derive(c, s)
    b = bonuses(c, s)
    s["credits"] = s["credits"] + d["revenue"] - d["upkeep"]
    s["lifetime"] = s["lifetime"] + d["revenue"]
    if s["credits"] < 0:
        s["credits"] = 0.0
        s["trust"] = s["trust"] - tu["unpaid_trust"]
    s["eng_hours"] = s["eng_hours"] + s["engineers"] * tu["engineer_output"] * b["eng"]
    s["debt"] = s["debt"] + legacy_units(c, s) * tu["legacy_debt"] * b["debt"]

    # 4. users and trust react to service quality
    ratio = d["ratio"]
    if ratio >= 0.95:
        growth = (tu["growth_base"] + s["users"] * tu["growth_rate"]) * (1 + 0.5 * _lvl(s, "marketing"))
        growth = growth * (1 + tu["insight_growth"] * s["insight"]) * (s["trust"] / 50) * b["growth"]
        market = next(e.market for e in c.eras if e.id == s["era"])
        growth = growth * max(0.0, 1 - s["users"] / market)
        s["users"] = s["users"] + growth
    else:
        s["users"] = s["users"] - s["users"] * tu["churn"] * (1 - ratio)
    if ratio >= 0.98:
        s["trust"] = min(100.0, s["trust"] + tu["trust_up"])
    else:
        s["trust"] = max(0.0, s["trust"] - (1 - ratio) * tu["trust_down"])
    s["trust"] = max(0.0, s["trust"])

    # 5. migrations progress
    mig = s["migration"]
    if mig is not None:
        spec = next(x for x in c.migrations if x.id == mig["id"])
        if spec.rollback_chance > 0 and not mig["checked"] and t - mig["started"] >= math.floor(spec.duration * 0.3):
            mig["checked"] = True
            if rand(s) < spec.rollback_chance:
                s["migration"] = None
                s["trust"] = max(0.0, s["trust"] - 3)
                _log(s, "rollback", spec.id)
                mig = None
        if mig is not None and spec.id == "strangler_fig":
            # retire legacy gradually: one unit every duration/total seconds
            total = sum(mig["legacy"].get(comp.id, 0) for comp in c.components)
            elapsed = t - mig["started"]
            should_be_gone = math.floor(total * elapsed / spec.duration)
            gone = total - legacy_units(c, s)
            while gone < should_be_gone and legacy_units(c, s) > 0:
                for comp in c.components:
                    if comp.era < s["era"] and _count(s, comp.id) > 0:
                        s["components"][comp.id] = _count(s, comp.id) - 1
                        break
                gone = gone + 1
        if mig is not None and t >= mig["ends_at"]:
            _finish_migration(c, s, spec)

    s["peak_rps"] = max(s["peak_rps"], d["served"])
    s["best_rps"] = max(s["best_rps"], s["peak_rps"])
    s["last"] = d
    _round_state(s)


def _finish_migration(c: TycoonContent, s: dict, spec) -> None:
    for comp in c.components:
        if comp.era < s["era"] and comp.id in s["components"]:
            s["components"][comp.id] = 0
    if spec.id == "strangler_fig":
        s["debt"] = max(0.0, s["debt"] - 20)
    s["migration"] = None
    _log(s, "migrated", spec.id)


def advance(c: TycoonContent, s: dict, to_tick: int) -> dict:
    s = deepcopy(s)
    while s["t"] < to_tick:
        step(c, s)
    if s["last"] is None:
        s["last"] = derive(c, s)
    return s


# ---------------- actions ----------------


def component_cost(c: TycoonContent, s: dict, comp_id: str) -> float:
    comp = next((x for x in c.components if x.id == comp_id), None)
    if comp is None:
        raise TycoonError("Unknown component.")
    return grown(comp.cost, comp.growth, _count(s, comp_id))


def upgrade_cost(c: TycoonContent, s: dict, up_id: str) -> float:
    up = next((x for x in c.upgrades if x.id == up_id), None)
    if up is None:
        raise TycoonError("Unknown upgrade.")
    return grown(up.cost, up.growth, _lvl(s, up_id))


def engineer_cost(c: TycoonContent, s: dict) -> float:
    return grown(c.tuning["engineer_cost"], c.tuning["engineer_growth"], s["engineers"] - 1)


def migration_cost(c: TycoonContent, s: dict, mig_id: str) -> float:
    spec = next((x for x in c.migrations if x.id == mig_id), None)
    if spec is None:
        raise TycoonError("Unknown migration strategy.")
    return r6(spec.eng_cost + spec.eng_cost_per_unit * legacy_units(c, s))


def replatform_gain(c: TycoonContent, s: dict) -> int:
    if s["era"] < 2 or s["lifetime"] < c.tuning["replatform_lifetime"]:
        return 0
    return math.floor(math.sqrt(s["lifetime"] / c.tuning["insight_divisor"]))


def _spend(s: dict, key: str, amount: float, what: str) -> None:
    if s[key] < amount:
        raise TycoonError(f"Not enough {what}.")
    s[key] = s[key] - amount


def apply(c: TycoonContent, s: dict, action: dict) -> tuple[dict, list[str]]:
    """Apply one player action at the current tick. Returns (new state, codex concepts touched)."""
    s = deepcopy(s)
    kind = action.get("type")
    concepts: list[str] = []
    tu = c.tuning
    if kind == "buy":
        comp = next((x for x in c.components if x.id == action.get("id")), None)
        if comp is None or comp.era > s["era"]:
            raise TycoonError("That component isn't available yet.")
        _spend(s, "credits", component_cost(c, s, comp.id), "credits")
        s["components"][comp.id] = _count(s, comp.id) + 1
        concepts += comp.concepts
    elif kind == "upgrade":
        up = next((x for x in c.upgrades if x.id == action.get("id")), None)
        if up is None or up.era > s["era"]:
            raise TycoonError("That upgrade isn't available yet.")
        if _lvl(s, up.id) >= up.max_level:
            raise TycoonError("Already at max level.")
        _spend(s, "credits", upgrade_cost(c, s, up.id), "credits")
        s["upgrades"][up.id] = _lvl(s, up.id) + 1
        concepts += up.concepts
    elif kind == "hire":
        _spend(s, "credits", engineer_cost(c, s), "credits")
        s["engineers"] = s["engineers"] + 1
    elif kind == "unlock_era":
        era = next((e for e in c.eras if e.id == s["era"] + 1), None)
        if era is None or era.locked:
            raise TycoonError("The next era isn't open yet. Coming in a future update.")
        if s["lifetime"] < era.unlock_lifetime:
            raise TycoonError("Earn more lifetime credits to unlock this era.")
        _spend(s, "credits", era.unlock_cost, "credits")
        s["era"] = era.id
        _log(s, "era", None, era.id)
        concepts += era.concepts
    elif kind == "resolve":
        x = next((i for i in s["incidents"] if i["id"] == action.get("id")), None)
        if x is None:
            raise TycoonError("That incident is already over.")
        inc = _incident(c, x["id"])
        _spend(s, "eng_hours", inc.resolve_cost, "engineer-hours")
        s["incidents"] = [i for i in s["incidents"] if i["id"] != inc.id]
        s["debt"] = s["debt"] + tu["hotfix_debt"]
        _log(s, "hotfix", inc.id)
    elif kind == "refactor":
        if s["debt"] <= 0:
            raise TycoonError("No debt to pay down.")
        _spend(s, "eng_hours", tu["refactor_cost"], "engineer-hours")
        s["debt"] = max(0.0, s["debt"] - tu["refactor_amount"])
        concepts.append("tech_debt")
    elif kind == "migrate":
        if s["migration"] is not None:
            raise TycoonError("A migration is already running.")
        if legacy_units(c, s) == 0:
            raise TycoonError("Nothing legacy to migrate.")
        spec = next((x for x in c.migrations if x.id == action.get("id")), None)
        if spec is None:
            raise TycoonError("Unknown migration strategy.")
        _spend(s, "eng_hours", migration_cost(c, s, spec.id), "engineer-hours")
        legacy = {comp.id: _count(s, comp.id) for comp in c.components if comp.era < s["era"] and _count(s, comp.id) > 0}
        s["migration"] = {"id": spec.id, "started": s["t"], "ends_at": s["t"] + spec.duration, "legacy": legacy, "checked": False}
        _log(s, "migrating", spec.id)
        if spec.trust_hit:
            s["trust"] = max(0.0, s["trust"] - spec.trust_hit)
        if spec.outage:
            _start_incident(c, s, "migration_outage")
        concepts += spec.concepts + ["legacy_systems"]
    elif kind == "unleash":
        if s["t"] < s["unleash_ready_at"]:
            raise TycoonError("The monkey is still recovering from its last rampage.")
        pool = chaos_pool(c, s)
        pick = pool[math.floor(rand(s) * len(pool))]
        s["unleash_ready_at"] = s["t"] + int(tu["unleash_cooldown"])
        started = _start_incident(c, s, pick.id)
        if started and _lvl(s, pick.mitigated_by) > 0:
            s["chaos_xp"] = s["chaos_xp"] + 1
            _log(s, "experiment_passed", pick.id)
        else:
            _log(s, "experiment_failed", pick.id)
        concepts.append("chaos_engineering")
    elif kind == "replatform":
        gain = replatform_gain(c, s)
        if gain <= 0:
            raise TycoonError("Reach era 2 and 300,000 lifetime credits to re-platform.")
        fresh = new_state(c, s["rng"], s["insight"] + gain, s["prestige"] + 1, max(s["best_rps"], s["peak_rps"]))
        fresh["t"] = s["t"]
        fresh["unleash_ready_at"] = s["t"]
        s = fresh
        _log(s, "replatformed", None, gain)
    else:
        raise TycoonError("Unknown action.")
    _round_state(s)
    s["last"] = derive(c, s)
    return s, concepts
