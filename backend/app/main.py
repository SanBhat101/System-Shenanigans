import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app.auth.routes import router as auth_router
from app.config import get_settings
from app.content.loader import validate_all
from app.routes.meta import router as meta_router
from app.routes.puzzles import router as puzzles_router
from app.routes.story import router as story_router
from app.routes.tycoon import router as tycoon_router

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(_: FastAPI):
    validate_all()  # refuse to start with broken content
    yield


app = FastAPI(title="System Shenanigans", lifespan=lifespan)
_origins = [o.strip().rstrip("/") for o in get_settings().cors_origins.split(",") if o.strip()]
if _origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
for r in (auth_router, story_router, puzzles_router, tycoon_router, meta_router):
    app.include_router(r)


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True}


def mount_frontend(application: FastAPI, static_dir: Path) -> None:
    """Serve the built React app (production image): hashed assets cached forever, SPA fallback."""
    root = static_dir.resolve()
    index = root / "index.html"

    @application.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def spa(path: str) -> Response:
        if path == "api" or path.startswith("api/"):
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        candidate = (root / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(root):
            immutable = path.startswith("assets/")
            cache = "public, max-age=31536000, immutable" if immutable else "public, max-age=3600"
            return FileResponse(candidate, headers={"Cache-Control": cache})
        if path.startswith("assets/"):  # a stale hashed chunk: 404, not HTML
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        return FileResponse(index, headers={"Cache-Control": "no-cache"})


_static = get_settings().static_dir
if _static and (Path(_static) / "index.html").is_file():
    mount_frontend(app, Path(_static))
