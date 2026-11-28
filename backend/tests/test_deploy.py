from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings, normalize_database_url
from app.main import mount_frontend


def test_neon_url_normalized_for_asyncpg():
    url, ssl = normalize_database_url(
        "postgresql://u:p@ep-x.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
    )
    assert url == "postgresql+asyncpg://u:p@ep-x.eu-central-1.aws.neon.tech/neondb"
    assert ssl is True


def test_plain_postgres_scheme_no_ssl_keeps_other_params():
    url, ssl = normalize_database_url("postgres://u:p@db:5432/app?application_name=shen")
    assert url == "postgresql+asyncpg://u:p@db:5432/app?application_name=shen"
    assert ssl is False


def test_database_url_env_wins_and_sets_ssl():
    s = Settings(DATABASE_URL="postgresql://u:p@h/d?sslmode=require", db_nullpool=False)
    assert s.database_url == "postgresql+asyncpg://u:p@h/d"
    assert s.engine_kwargs()["connect_args"] == {"ssl": "require"}
    assert "connect_args" not in Settings(DATABASE_URL=None).engine_kwargs()


def _spa(tmp_path) -> TestClient:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><div id=root></div>")
    (tmp_path / "assets" / "index-abc.js").write_text("console.log(1)")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    (tmp_path.parent / "secret.txt").write_text("nope")
    app = FastAPI()

    @app.get("/api/health")
    async def health() -> dict:
        return {"ok": True}

    mount_frontend(app, tmp_path)
    return TestClient(app)


def test_spa_serves_index_assets_and_deep_links(tmp_path):
    c = _spa(tmp_path)
    assert c.get("/api/health").json() == {"ok": True}
    for path in ("/", "/chaos", "/womm/case-1"):
        r = c.get(path)
        assert r.status_code == 200 and "id=root" in r.text
        assert r.headers["cache-control"] == "no-cache"
    r = c.get("/assets/index-abc.js")
    assert r.status_code == 200 and "immutable" in r.headers["cache-control"]
    assert c.get("/favicon.svg").text == "<svg/>"


def test_spa_never_masks_api_or_missing_assets(tmp_path):
    c = _spa(tmp_path)
    assert c.get("/api/nope").status_code == 404
    assert c.get("/api/nope").headers["content-type"].startswith("application/json")
    assert c.get("/assets/gone-123.js").status_code == 404
    assert "nope" not in c.get("/../secret.txt").text
    assert "nope" not in c.get("/%2e%2e/secret.txt").text


def test_no_cors_headers_when_origins_unset(client):
    # Same-origin everywhere (Vite proxy in dev, FastAPI serves the app in prod), so CORS stays off by default.
    r = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in r.headers
