import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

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
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in get_settings().cors_origins.split(",")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
for r in (auth_router, story_router, puzzles_router, tycoon_router, meta_router):
    app.include_router(r)


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True}
