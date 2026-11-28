from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    postgres_user: str = "shenanigans"
    postgres_password: str = "shenanigans"
    postgres_db: str = "shenanigans"
    postgres_host: str = "localhost"
    postgres_port: int = 5434

    jwt_secret: str = "dev-only-secret-change-me-dev-only-secret"
    access_token_minutes: int = 60
    refresh_token_days: int = 30

    cors_origins: str = "http://localhost:5174"
    db_nullpool: bool = False

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+asyncpg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
