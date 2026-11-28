from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from app.config import get_settings

_s = get_settings()
engine = (
    create_async_engine(_s.database_url, poolclass=NullPool, **_s.engine_kwargs(pooled=False))
    if _s.db_nullpool
    else create_async_engine(_s.database_url, **_s.engine_kwargs())
)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
