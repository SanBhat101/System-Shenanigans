"""Cross-mode helpers: codex unlocks and leaderboard submissions."""

import uuid

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.content.loader import codex
from app.models import CodexUnlock, LeaderboardEntry


async def unlock(session: AsyncSession, user_id: uuid.UUID, concept_ids: list[str], mode: str) -> list[str]:
    """Insert codex unlocks; returns the ids that are new for this user. Caller commits."""
    ids = [c for c in dict.fromkeys(concept_ids) if c in codex()]
    if not ids:
        return []
    have = set(
        (await session.scalars(select(CodexUnlock.concept_id).where(CodexUnlock.user_id == user_id, CodexUnlock.concept_id.in_(ids)))).all()
    )
    new = [c for c in ids if c not in have]
    if new:
        stmt = insert(CodexUnlock).values([{"user_id": user_id, "concept_id": c, "source_mode": mode} for c in new])
        await session.execute(stmt.on_conflict_do_nothing(index_elements=["user_id", "concept_id"]))
    return new


async def submit_score(session: AsyncSession, user_id: uuid.UUID, mode: str, board: str, score: float, meta: dict | None = None) -> None:
    """Keep each user's best score per board. Caller commits."""
    stmt = insert(LeaderboardEntry).values(mode=mode, board=board, user_id=user_id, score=score, meta=meta or {})
    stmt = stmt.on_conflict_do_update(
        index_elements=["mode", "board", "user_id"],
        set_={"score": stmt.excluded.score, "meta": stmt.excluded.meta, "updated_at": stmt.excluded.updated_at},
        where=LeaderboardEntry.score < stmt.excluded.score,
    )
    await session.execute(stmt)
