from functools import lru_cache
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# libpq-only query params that asyncpg rejects; sslmode is turned into connect_args instead.
_LIBPQ_ONLY = {"sslmode", "channel_binding"}
_SSL_MODES = {"require", "verify-ca", "verify-full"}


def normalize_database_url(raw: str) -> tuple[str, bool]:
    """Turn a hosted Postgres URL (Neon, Render…) into an asyncpg URL; return (url, needs_ssl)."""
    parts = urlsplit(raw.strip())
    scheme = parts.scheme
    if scheme in ("postgres", "postgresql", "postgresql+psycopg2", "postgresql+psycopg"):
        scheme = "postgresql+asyncpg"
    query = parse_qsl(parts.query, keep_blank_values=True)
    ssl = any(k in ("sslmode", "ssl") and v in _SSL_MODES | {"true"} for k, v in query)
    query = [(k, v) for k, v in query if k not in _LIBPQ_ONLY and k != "ssl"]
    return urlunsplit((scheme, parts.netloc, parts.path, urlencode(query), parts.fragment)), ssl


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    postgres_user: str = "shenanigans"
    postgres_password: str = "shenanigans"
    postgres_db: str = "shenanigans"
    postgres_host: str = "localhost"
    postgres_port: int = 5434
    # A full connection string (hosted DBs) wins over the postgres_* parts when set.
    database_url_env: str | None = Field(None, validation_alias="DATABASE_URL")

    jwt_secret: str = "dev-only-secret-change-me-dev-only-secret"
    access_token_minutes: int = 60
    refresh_token_days: int = 30

    # Comma-separated. Empty = no CORS: the browser always reaches the API same-origin
    # (Vite proxies /api in dev; FastAPI serves the built app in production). Only set
    # this if the frontend is ever hosted on a different origin than the API.
    cors_origins: str = ""
    db_nullpool: bool = False
    # Built frontend to serve from FastAPI (production image); unset in dev.
    static_dir: str | None = None

    @property
    def database_url(self) -> str:
        if self.database_url_env:
            return normalize_database_url(self.database_url_env)[0]
        return (
            f"postgresql+asyncpg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )

    def engine_kwargs(self, *, pooled: bool = True) -> dict[str, Any]:
        kw: dict[str, Any] = {}
        if self.database_url_env and normalize_database_url(self.database_url_env)[1]:
            kw["connect_args"] = {"ssl": "require"}
        if pooled and not self.db_nullpool:
            kw.update(pool_pre_ping=True, pool_size=5, max_overflow=5)
        return kw


@lru_cache
def get_settings() -> Settings:
    return Settings()
