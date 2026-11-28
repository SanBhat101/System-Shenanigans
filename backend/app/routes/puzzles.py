from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, select

from app.auth.deps import CurrentUser, SessionDep
from app.content.loader import cases
from app.engines import puzzle_engine as pe
from app.models import PuzzleProgress
from app.services import submit_score, unlock

router = APIRouter(prefix="/api/puzzles", tags=["puzzles"])


class InspectIn(BaseModel):
    artifact: str


class SolveIn(BaseModel):
    cause: str
    fix: str


def _case(case_id: str):
    c = cases().get(case_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such case.")
    return c


async def _progress_map(session: SessionDep, user: CurrentUser) -> dict[str, PuzzleProgress]:
    rows = (await session.scalars(select(PuzzleProgress).where(PuzzleProgress.user_id == user.id))).all()
    return {p.case_id: p for p in rows}


def _unlocked(case_id: str, prog: dict[str, PuzzleProgress]) -> bool:
    ordered = list(cases())
    i = ordered.index(case_id)
    return i == 0 or (ordered[i - 1] in prog and prog[ordered[i - 1]].best_stars > 0)


@router.get("")
async def list_cases(session: SessionDep, user: CurrentUser) -> list[dict]:
    prog = await _progress_map(session, user)
    return [
        {
            "id": c.id, "order": c.order, "title": c.title, "tagline": c.tagline, "concepts": c.concepts,
            "best_stars": prog[c.id].best_stars if c.id in prog else 0,
            "unlocked": _unlocked(c.id, prog),
        }
        for c in cases().values()
    ]


async def _open(session: SessionDep, user: CurrentUser, case_id: str) -> PuzzleProgress:
    case = _case(case_id)
    prog = await _progress_map(session, user)
    if not _unlocked(case.id, prog):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solve the previous case first.")
    p = prog.get(case.id)
    if p is None:
        p = PuzzleProgress(user_id=user.id, case_id=case.id, inspected=[], attempts=0, stars=0, best_stars=0)
        session.add(p)
        await session.flush()
    return p


def _view(case, p: PuzzleProgress) -> dict:
    out = pe.public_case(case, p.inspected)
    out.update(
        attempts=p.attempts, solved=p.solved_at is not None, stars=p.stars, best_stars=p.best_stars,
        explanation=case.explanation if p.solved_at else None,
        solution={"cause": case.solution_cause, "fix": case.solution_fix} if p.solved_at else None,
    )
    return out


@router.get("/{case_id}")
async def get_case(case_id: str, session: SessionDep, user: CurrentUser) -> dict:
    p = await _open(session, user, case_id)
    await session.commit()
    return _view(_case(case_id), p)


@router.post("/{case_id}/inspect")
async def inspect(case_id: str, body: InspectIn, session: SessionDep, user: CurrentUser) -> dict:
    case = _case(case_id)
    p = await _open(session, user, case_id)
    try:
        detail = pe.reveal(case, body.artifact)
    except pe.PuzzleError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
    if body.artifact not in p.inspected and p.solved_at is None:
        p.inspected = [*p.inspected, body.artifact]
    await session.commit()
    return {"artifact": body.artifact, **detail, "inspections": len(p.inspected)}


@router.post("/{case_id}/solve")
async def solve(case_id: str, body: SolveIn, session: SessionDep, user: CurrentUser) -> dict:
    case = _case(case_id)
    p = await _open(session, user, case_id)
    if p.solved_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Already solved. Replay the case to try for more stars.")
    p.attempts += 1
    verdict = pe.judge(case, body.cause, body.fix)
    new_concepts: list[str] = []
    if verdict["solved"]:
        now = datetime.now(UTC)
        p.solved_at = now
        p.time_ms = int((now - p.started_at).total_seconds() * 1000)
        p.stars = pe.stars(case, p.attempts, len(p.inspected))
        p.best_stars = max(p.best_stars, p.stars)
        new_concepts = await unlock(session, user.id, case.concepts, "womm")
        await session.flush()
        total = await session.scalar(select(func.coalesce(func.sum(PuzzleProgress.best_stars), 0)).where(PuzzleProgress.user_id == user.id))
        solved = await session.scalar(select(func.count()).where(PuzzleProgress.user_id == user.id, PuzzleProgress.best_stars > 0))
        await submit_score(session, user.id, "womm", "stars", float(total), {"solved": solved})
    await session.commit()
    return {**verdict, "new_concepts": new_concepts, "case": _view(case, p)}


@router.post("/{case_id}/replay")
async def replay(case_id: str, session: SessionDep, user: CurrentUser) -> dict:
    case = _case(case_id)
    p = await _open(session, user, case_id)
    p.inspected, p.attempts, p.stars, p.solved_at, p.time_ms = [], 0, 0, None, None
    p.started_at = datetime.now(UTC)
    await session.commit()
    return _view(case, p)
