"""story checkpoints

Revision ID: fcac80720fa2
Revises: 888643eeaa9e
Create Date: 2026-11-28 14:57:59.881390
"""
from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from alembic import op


revision: str = 'fcac80720fa2'
down_revision: str | None = '888643eeaa9e'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("story_saves", sa.Column("checkpoints", postgresql.JSONB(astext_type=sa.Text()), server_default="{}", nullable=False))


def downgrade() -> None:
    op.drop_column("story_saves", "checkpoints")
