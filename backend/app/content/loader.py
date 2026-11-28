import json
from functools import lru_cache
from pathlib import Path

from app.content.schemas import BONUS_KEYS, INCIDENT_KEYS, METRICS, RESOURCES, Act, Case, Concept, TycoonContent

ROOT = Path(__file__).parent


class ContentError(ValueError):
    pass


def _read(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


@lru_cache
def codex() -> dict[str, Concept]:
    items = [Concept.model_validate(c) for c in _read(ROOT / "codex.json")]
    return {c.id: c for c in items}


@lru_cache
def acts() -> dict[str, Act]:
    items = sorted((Act.model_validate(_read(p)) for p in (ROOT / "story").glob("act*.json")), key=lambda a: a.order)
    return {a.id: a for a in items}


def act1() -> Act:
    return acts()["act1"]


def act(act_id: str) -> Act:
    return acts()[act_id]


@lru_cache
def cases() -> dict[str, Case]:
    items = sorted(
        (Case.model_validate(_read(p)) for p in (ROOT / "puzzles").glob("*.json")), key=lambda c: c.order
    )
    return {c.id: c for c in items}


@lru_cache
def tycoon() -> TycoonContent:
    return TycoonContent.model_validate(_read(ROOT / "tycoon" / "tycoon.json"))


def _need(cond: bool, msg: str) -> None:
    if not cond:
        raise ContentError(msg)


def validate_all() -> None:
    """Cross-reference checks the pydantic shapes can't express. Raises ContentError."""
    cx = codex()

    def concepts_ok(where: str, ids: list[str]) -> None:
        for i in ids:
            _need(i in cx, f"{where}: unknown codex concept {i!r}")

    from app.engines.story_engine import BOSSES, TACTIC_EFFECTS

    seen_scenes: set[str] = set()
    comp_ids: set[str] = set()  # architecture accumulates across acts, so later acts may touch earlier components
    for act in acts().values():
        scenes = {s.id: s for s in act.scenes}
        _need(len(scenes) == len(act.scenes), f"{act.id}: duplicate scene ids")
        _need(not (set(scenes) & seen_scenes), f"{act.id}: scene ids must be unique across acts")
        seen_scenes |= set(scenes)
        _need(act.start in scenes, f"{act.id}: start scene missing")
        _need(act.next_act is None or act.next_act in acts(), f"{act.id}: unknown next act")
        comp_ids |= {c.id for c in act.components}
        _need(set(act.start_metrics) == set(METRICS), f"{act.id}: start_metrics must list every metric")
        for t in act.tactics:
            _need(t.id in TACTIC_EFFECTS, f"{act.id}: tactic {t.id} has no engine effect")
        _validate_scenes(act, scenes, comp_ids, concepts_ok, BOSSES)

    for case in cases().values():
        concepts_ok(f"case {case.id}", case.concepts)
        _need(case.solution_cause in {o.id for o in case.causes}, f"{case.id}: solution cause missing")
        _need(case.solution_fix in {o.id for o in case.fixes}, f"{case.id}: solution fix missing")
        _need(any(a.clue for a in case.artifacts), f"{case.id}: no clue artifacts")
    _validate_tycoon(concepts_ok)


def _validate_scenes(act: Act, scenes: dict, comp_ids: set[str], concepts_ok, bosses) -> None:
    for s in act.scenes:
        concepts_ok(f"scene {s.id}", s.concepts)
        if s.kind == "dialog":
            _need(bool(s.choices), f"dialog scene {s.id} has no choices")
        if s.kind == "boss":
            _need(s.boss in bosses, f"boss {s.id}: unknown boss kind {s.boss}")
            for t in (s.on_victory, s.on_pyrrhic, s.on_defeat):
                _need(t in scenes, f"boss {s.id} points at missing scene {t}")
        if s.kind == "ending":
            _need(s.result is not None and not s.choices, f"ending {s.id} malformed")
        for c in s.choices:
            _need(c.next in scenes, f"{s.id}/{c.id} -> missing scene {c.next}")
            for m in c.effects:
                _need(m in METRICS, f"{s.id}/{c.id}: unknown metric {m}")
            for k in [*c.add, *c.remove]:
                _need(k in comp_ids, f"{s.id}/{c.id}: unknown component {k}")


def _validate_tycoon(concepts_ok) -> None:
    t = tycoon()
    up_ids = {u.id for u in t.upgrades}
    for c in t.components:
        concepts_ok(f"component {c.id}", c.concepts)
        for r in c.provides:
            _need(r in RESOURCES, f"component {c.id}: unknown resource {r}")
    inc_ids = {i.id for i in t.incidents}
    for u in t.upgrades:
        concepts_ok(f"upgrade {u.id}", u.concepts)
        for k in u.bonus:
            _need(k in BONUS_KEYS, f"upgrade {u.id}: unknown bonus {k}")
        _need(u.mitigates is None or u.mitigates in inc_ids, f"upgrade {u.id}: mitigates unknown incident")
    for i in t.incidents:
        concepts_ok(f"incident {i.id}", i.concepts)
        _need(i.mitigated_by in up_ids, f"incident {i.id}: unknown mitigation {i.mitigated_by}")
        for k in [*i.effect, *i.mitigated_effect]:
            _need(k in INCIDENT_KEYS, f"incident {i.id}: unknown effect {k}")
    era_ids = [e.id for e in t.eras]
    _need(era_ids == list(range(1, len(era_ids) + 1)), "eras must be numbered 1..n")
    for x in [*t.components, *t.upgrades, *t.incidents]:
        _need(x.era in era_ids, f"{x.id}: unknown era {x.era}")
    for m in t.migrations:
        concepts_ok(f"migration {m.id}", m.concepts)
    for e in t.eras:
        concepts_ok(f"era {e.id}", e.concepts)
