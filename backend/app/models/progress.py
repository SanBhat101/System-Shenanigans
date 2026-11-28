import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Float, ForeignKey, Index, Integer, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

UserFK = lambda: mapped_column(  # noqa: E731
    UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True
)


class StorySave(Base):
    """One run of The Great Bottleneck per user. Replaying starts a fresh run."""

    __tablename__ = "story_saves"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    act: Mapped[str] = mapped_column(String(32))
    scene_id: Mapped[str] = mapped_column(String(64))
    metrics: Mapped[dict] = mapped_column(JSONB)
    architecture: Mapped[dict] = mapped_column(JSONB)
    flags: Mapped[list] = mapped_column(JSONB)
    history: Mapped[list] = mapped_column(JSONB)
    boss: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    runs_completed: Mapped[int] = mapped_column(Integer, default=0)
    # act id -> {metrics, architecture, flags} at the start of that act, so any reached act can be replayed
    checkpoints: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class PuzzleProgress(Base):
    __tablename__ = "puzzle_progress"
    __table_args__ = (UniqueConstraint("user_id", "case_id"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[uuid.UUID] = UserFK()
    case_id: Mapped[str] = mapped_column(String(64))
    inspected: Mapped[list] = mapped_column(JSONB, default=list)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    solved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    stars: Mapped[int] = mapped_column(Integer, default=0)
    best_stars: Mapped[int] = mapped_column(Integer, default=0)
    time_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)


class TycoonSave(Base):
    __tablename__ = "tycoon_saves"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    state: Mapped[dict] = mapped_column(JSONB)
    # Wall-clock time of tick 0. tick N happens at epoch + N seconds.
    epoch: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class CodexUnlock(Base):
    __tablename__ = "codex_unlocks"
    __table_args__ = (UniqueConstraint("user_id", "concept_id"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[uuid.UUID] = UserFK()
    concept_id: Mapped[str] = mapped_column(String(64))
    source_mode: Mapped[str] = mapped_column(String(16))
    unlocked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LeaderboardEntry(Base):
    __tablename__ = "leaderboard_entries"
    __table_args__ = (
        UniqueConstraint("mode", "board", "user_id"),
        Index("ix_leaderboard_rank", "mode", "board", "score"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    mode: Mapped[str] = mapped_column(String(16))
    board: Mapped[str] = mapped_column(String(32))
    user_id: Mapped[uuid.UUID] = UserFK()
    score: Mapped[float] = mapped_column(Float)
    meta: Mapped[dict] = mapped_column(JSONB, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
