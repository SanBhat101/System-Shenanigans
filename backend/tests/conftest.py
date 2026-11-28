import asyncio
import os

os.environ["POSTGRES_DB"] = "shenanigans_test"
os.environ["DB_NULLPOOL"] = "true"

import asyncpg  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.config import get_settings  # noqa: E402


async def _reset_db() -> None:
    s = get_settings()
    admin = await asyncpg.connect(
        user=s.postgres_user, password=s.postgres_password, host=s.postgres_host, port=s.postgres_port, database="postgres"
    )
    await admin.execute(f'DROP DATABASE IF EXISTS "{s.postgres_db}" WITH (FORCE)')
    await admin.execute(f'CREATE DATABASE "{s.postgres_db}"')
    await admin.close()

    from app.db import Base, engine
    import app.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await engine.dispose()


@pytest.fixture(scope="session", autouse=True)
def database():
    asyncio.run(_reset_db())
    yield


@pytest.fixture
def client():
    from app.main import app

    with TestClient(app) as c:
        yield c


_n = 0


def auth(tok: str) -> dict:
    return {"Authorization": f"Bearer {tok}"}


def guest(client: TestClient, name: str = "Tester") -> dict:
    r = client.post("/api/auth/guest", json={"display_name": name})
    assert r.status_code == 200, r.text
    return r.json()


def unique(prefix: str = "user") -> str:
    global _n
    _n += 1
    return f"{prefix}_{os.getpid()}_{_n}"
