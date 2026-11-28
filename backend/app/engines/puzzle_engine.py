"""Works On My Machine: pure puzzle rules. Solutions never leave this module except after a solve."""

from app.content.schemas import Case


class PuzzleError(ValueError):
    pass


def public_case(case: Case, inspected: list[str]) -> dict:
    """What the client may see: artifact names always, contents only once inspected."""
    seen = set(inspected)
    return {
        "id": case.id,
        "order": case.order,
        "title": case.title,
        "tagline": case.tagline,
        "reporter": case.reporter,
        "ticket": case.ticket,
        "symptom_local": case.symptom_local,
        "symptom_prod": case.symptom_prod,
        "par_inspections": case.par_inspections,
        "artifacts": [
            {"id": a.id, "name": a.name, "kind": a.kind, **(reveal(case, a.id) if a.id in seen else {})}
            for a in case.artifacts
        ],
        "causes": [o.model_dump() for o in case.causes],
        "fixes": [o.model_dump() for o in case.fixes],
    }


def reveal(case: Case, artifact_id: str) -> dict:
    a = next((x for x in case.artifacts if x.id == artifact_id), None)
    if a is None:
        raise PuzzleError("There's no such artifact in this case.")
    return {"local": a.local, "prod": a.prod, "clue": a.clue, "revealed": True}


def stars(case: Case, attempts: int, inspections: int) -> int:
    if attempts == 1 and inspections <= case.par_inspections:
        return 3
    if attempts <= 2:
        return 2
    return 1


def judge(case: Case, cause: str, fix: str) -> dict:
    cause_ok = cause == case.solution_cause
    fix_ok = fix == case.solution_fix
    if cause_ok and fix_ok:
        return {"solved": True, "cause_ok": True, "fix_ok": True}
    quip = case.wrong_cause_quip if not cause_ok else case.wrong_fix_quip
    return {"solved": False, "cause_ok": cause_ok, "fix_ok": fix_ok, "quip": quip}
