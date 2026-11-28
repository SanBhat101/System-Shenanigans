"""Codex, leaderboards and the hub summary."""

from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select

from app.auth.deps import CurrentUser, SessionDep
from app.content.loader import acts, cases, codex
from app.models import CodexUnlock, LeaderboardEntry, PuzzleProgress, StorySave, TycoonSave, User

router = APIRouter(prefix="/api", tags=["meta"])

BOARDS = {("bottleneck", "health"), ("bottleneck", "health_act2"), ("bottleneck", "health_act3"), ("womm", "stars"), ("chaos", "peak_rps")}


@router.get("/codex")
async def get_codex(session: SessionDep, user: CurrentUser) -> dict:
    rows = (await session.execute(select(CodexUnlock.concept_id, CodexUnlock.source_mode, CodexUnlock.unlocked_at).where(CodexUnlock.user_id == user.id))).all()
    got = {r.concept_id: r for r in rows}
    items = []
    for c in codex().values():
        u = got.get(c.id)
        items.append(
            {
                "id": c.id, "name": c.name, "category": c.category, "modes": c.modes,
                "unlocked": u is not None,
                "summary": c.summary if u else None,
                "detail": c.detail if u else None,
                "source_mode": u.source_mode if u else None,
                "unlocked_at": u.unlocked_at.isoformat() if u else None,
            }
        )
    return {"total": len(items), "unlocked": len(got), "concepts": items}


@router.get("/leaderboards/{mode}/{board}")
async def leaderboard(
    mode: Literal["bottleneck", "womm", "chaos"], board: str, session: SessionDep, user: CurrentUser, limit: int = Query(20, ge=1, le=100)
) -> dict:
    if (mode, board) not in BOARDS:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such leaderboard.")
    where = (LeaderboardEntry.mode == mode, LeaderboardEntry.board == board)
    rows = (
        await session.execute(
            select(LeaderboardEntry.score, LeaderboardEntry.meta, LeaderboardEntry.user_id, User.display_name, User.avatar_seed)
            .join(User, User.id == LeaderboardEntry.user_id)
            .where(*where)
            .order_by(LeaderboardEntry.score.desc(), LeaderboardEntry.updated_at)
            .limit(limit)
        )
    ).all()
    mine = await session.scalar(select(LeaderboardEntry.score).where(*where, LeaderboardEntry.user_id == user.id))
    my_rank = None
    if mine is not None:
        my_rank = 1 + await session.scalar(select(func.count()).where(*where, LeaderboardEntry.score > mine))
    return {
        "mode": mode,
        "board": board,
        "entries": [
            {"rank": i + 1, "name": r.display_name, "avatar_seed": r.avatar_seed, "score": r.score, "meta": r.meta, "me": r.user_id == user.id}
            for i, r in enumerate(rows)
        ],
        "me": {"score": mine, "rank": my_rank},
    }


@router.get("/me/summary")
async def summary(session: SessionDep, user: CurrentUser) -> dict:
    story = await session.get(StorySave, user.id)
    tyc = await session.get(TycoonSave, user.id)
    stars = await session.scalar(select(func.coalesce(func.sum(PuzzleProgress.best_stars), 0)).where(PuzzleProgress.user_id == user.id))
    solved = await session.scalar(select(func.count()).where(PuzzleProgress.user_id == user.id, PuzzleProgress.best_stars > 0))
    unlocked = await session.scalar(select(func.count()).where(CodexUnlock.user_id == user.id))
    return {
        "bottleneck": {
            "started": story is not None,
            "step": len([h for h in story.history if "choice" in h]) if story else 0,
            "runs_completed": story.runs_completed if story else 0,
            "act": acts()[story.act].order if story and story.act in acts() else 1,
            "acts": len(acts()),
        },
        "womm": {"solved": solved, "total": len(cases()), "stars": stars, "max_stars": 3 * len(cases())},
        "chaos": {
            "started": tyc is not None,
            "era": tyc.state["era"] if tyc else 1,
            "prestige": tyc.state["prestige"] if tyc else 0,
            "best_rps": max(tyc.state["best_rps"], tyc.state["peak_rps"]) if tyc else 0,
        },
        "codex": {"unlocked": unlocked, "total": len(codex())},
    }
