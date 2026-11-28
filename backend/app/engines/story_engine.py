"""The Great Bottleneck: pure story rules. No I/O; routes persist what these return."""

from dataclasses import dataclass, field

from app.content.schemas import METRICS, Act, Choice, Scene, Tactic

# Traffic for the Thundering Herd surge. Wave index 3 is midnight: every cache key expires at once.
WAVES = (240, 380, 520, 760, 640, 720, 800, 860)
MIDNIGHT = 3
BOT_SHARE = 0.35
READ_SHARE = 0.8

APP_CAP, DB_CAP, REPLICA_CAP, WORKER_CAP, REPORT_LOAD = 450.0, 420.0, 300.0, 380.0, 160.0
TIER_NAMES = {
    "app": "app servers",
    "db": "primary database",
    "replica": "read replicas",
    "workers": "queue workers",
}


class StoryError(ValueError):
    pass


@dataclass
class Run:
    scene_id: str
    metrics: dict[str, int]
    architecture: dict[str, int]
    flags: list[str] = field(default_factory=list)
    history: list[dict] = field(default_factory=list)
    boss: dict | None = None
    act: str = "act1"


def new_run(act: Act) -> Run:
    return Run(act.start, dict(act.start_metrics), dict(act.start_architecture), act=act.id)


def carry_into(prev: Run, act: Act) -> Run:
    """Start `act` from where the previous act ended. Metrics drift halfway back toward the act's baseline."""
    if prev.boss is None or "result" not in prev.boss:
        raise StoryError("Finish this act's battle before moving on.")
    metrics = {m: clamp(round((prev.metrics[m] + act.start_metrics[m]) / 2)) for m in METRICS}
    arch = dict(prev.architecture)
    for k, n in act.start_architecture.items():
        arch[k] = arch.get(k, 0) + n
    flags = prev.flags + [f"{prev.act}_{prev.boss['result']}"]
    return Run(act.start, metrics, arch, flags, [], None, act.id)


def available(scene: Scene, flags: list[str]) -> list[Choice]:
    fs = set(flags)
    return [c for c in scene.choices if set(c.requires) <= fs and not (set(c.forbids) & fs)]


def clamp(v: int) -> int:
    return max(0, min(100, v))


def choose(act: Act, run: Run, scene_id: str, choice_id: str) -> Run:
    scenes = {s.id: s for s in act.scenes}
    if scene_id != run.scene_id:
        raise StoryError("That scene has already passed. Reload to continue from where you are.")
    scene = scenes[run.scene_id]
    choice = next((c for c in available(scene, run.flags) if c.id == choice_id), None)
    if choice is None:
        raise StoryError("That option isn't open to you right now.")
    metrics = {m: clamp(run.metrics[m] + choice.effects.get(m, 0)) for m in METRICS}
    arch = dict(run.architecture)
    for k, n in choice.add.items():
        arch[k] = arch.get(k, 0) + n
    for k in choice.remove:
        arch.pop(k, None)
    flags = run.flags + [f for f in choice.flags if f not in run.flags]
    history = run.history + [{"scene": scene.id, "choice": choice.id, "effects": choice.effects}]
    nxt = Run(choice.next, metrics, arch, flags, history, None, run.act)
    target = scenes[nxt.scene_id]
    if target.kind == "boss":
        nxt.boss = start_boss(act, target.boss, arch, flags, metrics)
        nxt.boss["metrics_at_boss"] = metrics
    return nxt


def start_boss(act: Act, kind: str, arch: dict[str, int], flags: list[str], metrics: dict[str, int]) -> dict:
    if kind == "thundering_herd":
        return simulate_surge(arch, flags)
    if kind == "split_brain":
        return simulate_partition(arch, flags)
    return final_start(act, arch, flags, metrics)


def resolve_boss(act: Act, run: Run) -> Run:
    scene = {s.id: s for s in act.scenes}[run.scene_id]
    if scene.kind != "boss" or run.boss is None:
        raise StoryError("There's no battle here.")
    if run.boss.get("result") is None:
        raise StoryError("The battle isn't over yet.")
    target = {"victory": scene.on_victory, "pyrrhic": scene.on_pyrrhic, "defeat": scene.on_defeat}[run.boss["result"]]
    return Run(target, run.metrics, run.architecture, run.flags, run.history + [{"scene": scene.id, "boss": run.boss["result"]}], run.boss, run.act)


def simulate_surge(arch: dict[str, int], flags: list[str]) -> dict:
    """Deterministic traffic surge. Returns per-wave utilization per tier and the outcome."""
    f = set(flags)
    apps = max(1, arch.get("app", 1))
    has_cache = arch.get("cache", 0) > 0
    replicas = arch.get("replica", 0)
    has_queue = arch.get("queue", 0) > 0
    workers = arch.get("workers", 0)

    app_cap = APP_CAP * apps * (2.0 if "big_box" in f else 1.0) * (1.25 if "profiled" in f else 1.0)
    if apps > 1 and arch.get("lb", 0) == 0:
        app_cap = APP_CAP
    if "sticky" in f and apps > 1:
        app_cap *= 0.85  # uneven spread

    db_cap = DB_CAP * (2.0 if "db_index" in f else 1.0) * (1.5 if "denormalized" in f else 1.0) * (1.6 if "big_db" in f else 1.0)
    replica_cap = REPLICA_CAP * replicas
    worker_cap = WORKER_CAP * workers * (0.4 if "poison_loop" in f else 1.0)
    qmult = 3.0 if "n_plus_one" in f and "eager" not in f else 1.0
    base_hit = 0.0
    if has_cache:
        base_hit = 0.9 if "write_through" in f else 0.85
        if "short_ttl" in f:
            base_hit -= 0.2
    bot_block = 1.0 if "rate_limit" in f else 0.5 if "blocklist" in f else 0.0

    waves = []
    for i, human in enumerate(WAVES):
        midnight = i == MIDNIGHT
        bots = human * BOT_SHARE / (1 - BOT_SHARE) * (1 - bot_block)
        ingress = human + bots
        cap_app = app_cap * (1.8 if "autoscale" in f and i >= 2 else 1.0)
        reads = ingress * READ_SHARE
        writes = ingress - reads
        hit = base_hit
        stampede = 1.0
        if midnight and has_cache:
            if "herd_shield" in f:
                pass
            elif "prewarm" in f:
                hit *= 0.7
            else:
                hit, stampede = 0.0, 1.5
        db_reads = reads * (1 - hit) * qmult * stampede
        to_replica = min(db_reads * 0.7, replica_cap) if replicas else 0.0
        db_reads -= to_replica
        report = 0.0 if ("warehouse" in f) else (REPORT_LOAD * 2 if midnight else 0.0) if "nightly_reports" in f else REPORT_LOAD
        if "reports_on_replica" in f and replicas:
            to_replica += report
            report = 0.0
        dupes = 1.2 if has_queue and "idempotent" not in f and "vendor_lockin" not in f else 1.0
        if has_queue:
            w = writes * dupes
            db_writes = min(w, worker_cap)
            util_workers = w / worker_cap if worker_cap else 9.0
        else:
            db_writes = writes * (0.6 if "batch" in f else 1.0) * (1.3 if "long_timeouts" in f else 1.0)
            util_workers = 0.0
        util = {
            "app": ingress / cap_app,
            "db": (db_reads + db_writes + report) / db_cap,
            "replica": (to_replica / replica_cap) if replicas else 0.0,
            "workers": util_workers,
        }
        served = min(1.0, *(1.0 / u for k, u in util.items() if u > 0 and k != "workers"))
        if has_queue and util_workers > 1.0:
            # Accepted into the queue but drained late: users feel lag, not failure.
            served *= 0.97
        waves.append({"rps": round(ingress), "midnight": midnight, "util": {k: round(v, 3) for k, v in util.items()}, "served": round(served, 4)})

    avg = sum(w["served"] for w in waves) / len(waves)
    peak = {k: max(w["util"][k] for w in waves) for k in TIER_NAMES}
    weakest = max(peak, key=lambda k: peak[k])
    result = "victory" if avg >= 0.97 else "pyrrhic" if avg >= 0.82 else "defeat"
    return {
        "boss": "thundering_herd",
        "waves": waves,
        "avg_served": round(avg, 4),
        "result": result,
        "weakest": weakest,
        "weakest_name": TIER_NAMES[weakest],
        "peak_util": {k: round(v, 3) for k, v in peak.items()},
    }


def health_score(run: Run) -> int:
    """Architecture Health for the leaderboard: metric average, scaled by how the surge went."""
    base = sum(run.metrics.values()) / len(run.metrics)
    mult = {"victory": 1.25, "pyrrhic": 1.0, "defeat": 0.75}[run.boss["result"]] if run.boss else 1.0
    served = (run.boss.get("score") or run.boss.get("avg_served") or 0) if run.boss else 0
    return round(base * mult * 10 + served * 250)


# ---------------- Act II: Split-Brain (the partition) ----------------

PARTITION_PHASES = (
    ("calm", "Calm before the Alignment"),
    ("hotspot", "The Singer of Tessaly posts"),
    ("cut", "The Kel Divide link is cut"),
    ("cut_long", "Still cut: both sides keep writing"),
    ("heal", "The link returns: reconcile"),
    ("aftershock", "Aftershock: retries and a slow neighbour"),
)
PARTITION_WEAK = {
    "writes": "write path",
    "hot_shard": "hottest shard",
    "divide": "link across the Kel Divide",
    "failover": "failover logic",
    "events": "event pipeline",
    "dependencies": "calls to slow neighbours",
}
TESSALY_SHARE = 0.4


def _write_capacity(arch: dict[str, int], f: set[str]) -> tuple[float, float]:
    """(capacity, skew) for the write path. Demand is 1.0; the hot phase multiplies it by 1.6."""
    cap = 0.55 * (1.5 if "big_db" in f else 1.0) * (1.5 if "big_db2" in f else 1.0) * (1.3 if "db_index" in f else 1.0)
    cap *= 1.25 if "archival" in f else 1.0
    if arch.get("queue", 0):
        cap *= 1.2
    shards = arch.get("shard", 0)
    if shards:
        cap *= 0.85 * shards  # some cross-shard overhead
    # share of capacity a celebrity's single hot key can actually use
    if not shards:
        skew = 1.0
    elif "salted_keys" in f:
        skew = 0.9
    elif "shard_by_world" in f:
        skew = 0.3
    else:
        skew = 0.45
    return cap, skew


def simulate_partition(arch: dict[str, int], flags: list[str]) -> dict:
    """Deterministic six-phase drill. Each phase scores served traffic and data integrity (0..1)."""
    f = set(flags)
    cap, skew = _write_capacity(arch, f)
    region = arch.get("region", 0) > 0
    cdn = arch.get("cdn", 0) > 0
    read_help = (0.06 if cdn else 0.0) + (0.05 if arch.get("read_model", 0) else 0.0) + (0.04 if arch.get("cache", 0) else 0.0)
    phases = []
    for pid, label in PARTITION_PHASES:
        served, integrity, blame = 1.0, 1.0, "writes"
        writes_ok = min(1.0, cap / 1.0)
        if pid == "hotspot":
            demand = 1.6 * (0.7 if "hot_cache" in f else 1.0) * (0.85 if "fan_throttle" in f else 1.0)
            hot_ok = min(1.0, cap * skew * (4 if arch.get("shard", 0) else 1) / (demand * (0.6 if arch.get("shard", 0) else 1.0)))
            writes_ok = min(writes_ok, hot_ok)
            blame = "hot_shard" if arch.get("shard", 0) else "writes"
        served = 0.55 + 0.45 * writes_ok + read_help * 0.5
        if pid in ("cut", "cut_long"):
            long = pid == "cut_long"
            blame = "divide"
            if not region:
                # Tessaly is cut off from the only region. A CDN still answers reads.
                served = (1 - TESSALY_SHARE) + TESSALY_SHARE * (0.55 if cdn else 0.0)
            elif "active_active" in f:
                if "crdt" in f:
                    served, integrity = 0.99, 0.99
                elif "quorum" in f:
                    served, integrity = 1 - TESSALY_SHARE * 0.5, 1.0
                else:  # last write wins
                    served, integrity = 0.99, (0.6 if long else 0.72)
            else:  # active-passive
                if "naive_failover" in f:
                    served, integrity, blame = 0.98, (0.45 if long else 0.6), "failover"
                elif "manual_failover" in f:
                    served = (0.66 if not long else 0.86)
                    blame = "failover"
                else:  # leases + fencing: the standby stays read-only until it may safely take over
                    served = 1 - TESSALY_SHARE * (0.45 if not long else 0.25)
            served = served * min(1.0, 0.75 + 0.25 * writes_ok) + read_help * 0.4
            if "two_pc" in f:
                served -= 0.12  # coordinators hold locks across the cut
            if "hope" in f:
                integrity -= 0.12  # half-finished cargo bookings
            if "game_day" in f:
                served += 0.03
        if pid == "heal":
            blame = "events"
            served = 0.9 + 0.05 * writes_ok + (0.03 if "runbook" in f else 0.0) + (0.03 if "game_day" in f else 0.0)
            if "dual_write" in f:
                integrity -= 0.25
            if region and "active_active" in f and "crdt" not in f and "quorum" not in f:
                integrity -= 0.15  # last-write-wins quietly discards one side
            if region and "naive_failover" in f and "active_active" not in f:
                integrity -= 0.3  # two primaries' histories must be hand-merged
        if pid == "aftershock":
            blame = "dependencies"
            served = 0.97 if "breakers" in f else 0.92 if "bulkheads" in f else 0.62 if "big_pools" in f else 0.8
            served += (0.03 if "rate_limit" in f else 0.0) + (0.02 if "game_day" in f else 0.0)
            if "idempotent" not in f and "saga" not in f:
                integrity -= 0.15  # retried bookings land twice
        served = max(0.0, min(1.0, served))
        integrity = max(0.0, min(1.0, integrity))
        phases.append({"id": pid, "label": label, "served": round(served, 4), "integrity": round(integrity, 4), "blame": blame})
    avg_served = sum(p["served"] for p in phases) / len(phases)
    avg_integrity = sum(p["integrity"] for p in phases) / len(phases)
    score = 0.6 * avg_served + 0.4 * avg_integrity
    worst = min(phases, key=lambda p: p["served"] * 0.6 + p["integrity"] * 0.4)
    result = "victory" if score >= 0.935 else "pyrrhic" if score >= 0.885 else "defeat"
    return {
        "boss": "split_brain",
        "phases": phases,
        "avg_served": round(avg_served, 4),
        "avg_integrity": round(avg_integrity, 4),
        "score": round(score, 4),
        "result": result,
        "weakest": worst["blame"],
        "weakest_name": PARTITION_WEAK[worst["blame"]],
    }


# ---------------- Act III: The Big Bottleneck (interactive) ----------------

FINAL_TIERS = {
    "edge": "front door",
    "app": "app servers",
    "cache": "caches",
    "db": "databases",
    "async": "queues and workers",
    "network": "cross-region links",
    "team": "team itself",
}
FINAL_DEMAND = (1.0, 1.3, 1.6, 1.9)
FINAL_BASE = {"edge": 1.05, "app": 1.0, "cache": 0.9, "db": 0.8, "async": 0.9, "network": 1.0, "team": 1.0}
# Flags carried from all three acts: capacity added (or removed) per tier.
FINAL_FLAGS: dict[str, dict[str, float]] = {
    "edge": {"rate_limit": 0.15, "blocklist": 0.05, "hot_cache": 0.1, "cells": 0.15},
    "app": {"horizontal": 0.2, "autoscale": 0.25, "profiled": 0.15, "stateless": 0.1, "big_box": 0.1, "hedging": 0.15,
            "aggregate": 0.2, "cells": 0.2, "breakers": 0.1, "nightly_restart": -0.1, "big_pools": -0.15, "ship_it": -0.1},
    "cache": {"write_through": 0.1, "herd_shield": 0.2, "prewarm": 0.1, "invalidate_on_write": 0.05, "short_ttl": -0.1,
              "hot_cache": 0.15, "aggregate": 0.05},
    "db": {"db_index": 0.2, "big_db": 0.1, "big_db2": 0.1, "denormalized": 0.05, "warehouse": 0.1, "reports_on_replica": 0.05,
           "shard_hash": 0.55, "shard_ring": 0.7, "shard_by_world": 0.35, "salted_keys": 0.15, "expand_contract": 0.1,
           "big_bang_schema": -0.2, "cells": 0.2, "n_plus_one": -0.15, "eager": 0.15, "archival": 0.05, "scatter": -0.05,
           "replay_migration": 0.05},
    "async": {"dlq": 0.1, "idempotent": 0.1, "outbox": 0.2, "cdc": 0.2, "saga": 0.1, "poison_loop": -0.3, "dual_write": -0.15,
              "queue_all": 0.2, "two_pc": -0.15, "batch": 0.05},
    "network": {"fencing": 0.2, "quorum": 0.15, "crdt": 0.25, "naive_failover": -0.25, "breakers": 0.15, "bulkheads": 0.15,
                "big_pools": -0.1, "cells": 0.1, "game_day": 0.05, "single_truth": 0.1, "lww": -0.05, "manual_failover": 0.05},
    "team": {"ownership": 0.4, "slo": 0.25, "tracing": 0.15, "feature_flags": 0.1, "final_game_day": 0.15, "game_day": 0.1,
             "runbook": 0.1, "arch_board": -0.1, "free_for_all": -0.15, "five_nines_mandate": -0.15, "log_everything": -0.05,
             "canary_cells": 0.05, "rested": 0.2, "dashboards": 0.03, "no_slo": -0.05, "complacent": -0.05},
}
FINAL_ARCH = {"edge": {"lb": 0.25, "cdn": 0.35, "rate_limiter": 0.05}, "cache": {"cache": 0.4, "read_model": 0.25, "cdn": 0.1},
              "db": {"replica": 0.06}, "async": {"queue": 0.35, "workers": 0.08, "event_log": 0.15},
              "network": {"region": 0.3, "cdn": 0.15}, "app": {"app": 0.15, "cell": 0.05}}
# id -> what the move does. Content (act3.json) supplies names, blurbs, unlock flags and use counts.
TACTIC_EFFECTS = {
    "hold": "nothing",
    "scale": "target x1.4",
    "reserve": "target x1.6",
    "cells": "every tier x1.2",
    "shed": "demand x0.8 for the rest of the fight",
    "degrade": "demand x0.88 for two rounds",
}
BOSSES = ("thundering_herd", "split_brain", "big_bottleneck")


def final_capacity(arch: dict[str, int], flags: list[str], metrics: dict[str, int]) -> dict[str, float]:
    f = set(flags)
    cap = {}
    for tier, base in FINAL_BASE.items():
        v = base + sum(d for flag, d in FINAL_FLAGS[tier].items() if flag in f)
        for comp, per in FINAL_ARCH.get(tier, {}).items():
            n = arch.get(comp, 0)
            v += per * (min(n, 4) if comp in ("replica", "workers", "app", "cell") else (1 if n else 0))
        if tier == "db" and arch.get("shard", 0):
            v += 0.08 * arch["shard"]
        if tier == "team":
            v += (metrics.get("morale", 50) - 50) / 100 + (metrics.get("maintainability", 50) - 50) / 150
        cap[tier] = round(max(0.3, v), 4)
    return cap


def _final_util(boss: dict, rnd: int) -> dict[str, float]:
    demand = FINAL_DEMAND[rnd] * boss["demand_mult"] * (0.88 if boss["degrade_left"] > 0 else 1.0)
    return {t: round(demand / boss["cap"][t], 4) for t in FINAL_TIERS}


def final_start(act: Act, arch: dict[str, int], flags: list[str], metrics: dict[str, int]) -> dict:
    f = set(flags)
    tactics = [t for t in act.tactics if set(t.requires) <= f]
    boss = {
        "boss": "big_bottleneck",
        "round": 0,
        "rounds": len(FINAL_DEMAND),
        "demand": list(FINAL_DEMAND),
        "cap": final_capacity(arch, flags, metrics),
        "demand_mult": 1.0,
        "degrade_left": 0,
        "traced": "tracing" in f,
        "foresight": "final_game_day" in f or "game_day" in f,
        "uses": {t.id: t.uses for t in tactics},
        "log": [],
        "result": None,
    }
    boss["preview"] = _final_util(boss, 0)
    return boss


def final_move(act: Act, run: Run, tactic_id: str, target: str | None) -> Run:
    scene = next(s for s in act.scenes if s.id == run.scene_id)
    boss = run.boss
    if scene.kind != "boss" or boss is None or boss.get("boss") != "big_bottleneck":
        raise StoryError("There's no battle here.")
    if boss["result"] is not None:
        raise StoryError("The battle is already over.")
    tactic: Tactic | None = next((t for t in act.tactics if t.id == tactic_id), None)
    if tactic is None or boss["uses"].get(tactic_id, 0) <= 0:
        raise StoryError("That move isn't available.")
    if tactic.targeted and target not in FINAL_TIERS:
        raise StoryError("Pick a tier to target.")
    b = {**boss, "cap": dict(boss["cap"]), "uses": dict(boss["uses"]), "log": list(boss["log"])}
    if tactic_id != "hold":
        b["uses"][tactic_id] -= 1
    if tactic_id == "scale":
        b["cap"][target] = round(b["cap"][target] * 1.4, 4)
    elif tactic_id == "reserve":
        b["cap"][target] = round(b["cap"][target] * 1.6, 4)
    elif tactic_id == "cells":
        b["cap"] = {t: round(v * 1.2, 4) for t, v in b["cap"].items()}
    elif tactic_id == "shed":
        b["demand_mult"] = round(b["demand_mult"] * 0.8, 4)
    elif tactic_id == "degrade":
        b["degrade_left"] = 2
    rnd = b["round"]
    util = _final_util(b, rnd)
    narrowest = max(util, key=lambda t: util[t])
    served = round(min(1.0, 1.0 / util[narrowest]), 4)
    b["log"].append({"round": rnd, "tactic": tactic_id, "target": target if tactic.targeted else None,
                     "util": util, "narrowest": narrowest, "served": served})
    b["degrade_left"] = max(0, b["degrade_left"] - 1)
    b["round"] = rnd + 1
    if b["round"] >= b["rounds"]:
        avg = sum(x["served"] for x in b["log"]) / len(b["log"])
        b["avg_served"] = round(avg, 4)
        b["result"] = "victory" if avg >= 0.93 else "pyrrhic" if avg >= 0.75 else "defeat"
        last = b["log"][-1]["narrowest"]
        b["weakest"], b["weakest_name"] = last, FINAL_TIERS[last]
        b["peak_util"] = {t: max(x["util"][t] for x in b["log"]) for t in FINAL_TIERS}
        b["preview"] = None
    else:
        b["preview"] = _final_util(b, b["round"])
    return Run(run.scene_id, run.metrics, run.architecture, run.flags, run.history, b, run.act)


def public_boss(boss: dict | None) -> dict | None:
    """What the client may see. Without distributed tracing you only see the symptom, never the cause."""
    if boss is None or boss.get("boss") != "big_bottleneck" or boss.get("traced"):
        return boss
    out = {k: v for k, v in boss.items() if k != "cap"}
    if boss.get("preview"):
        worst = max(boss["preview"].values())
        if boss.get("foresight"):
            # a game-day rehearsal tells you where the next squeeze lands, though not by how much
            out["hint"] = max(boss["preview"], key=lambda t: boss["preview"][t])
        out["preview"] = {t: (worst if t == "app" else None) for t in FINAL_TIERS}
    if boss["result"] is None:
        out["log"] = [{**x, "util": {t: (max(x["util"].values()) if t == "app" else None) for t in FINAL_TIERS}, "narrowest": None} for x in boss["log"]]
    return out
