import math
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from app.auth.deps import CurrentUser, SessionDep
from app.content.loader import tycoon
from app.engines import tycoon_sim as ts
from app.models import TycoonSave
from app.services import submit_score, unlock

router = APIRouter(prefix="/api/tycoon", tags=["tycoon"])
CLOCK_SLACK = 3  # ticks a client may be ahead of the server clock


class ActionIn(BaseModel):
    at: int
    action: dict


class SyncIn(BaseModel):
    at: int


def _now_tick(save: TycoonSave) -> int:
    return math.floor((datetime.now(UTC) - save.epoch).total_seconds())


async def _load(session: SessionDep, user: CurrentUser) -> tuple[TycoonSave, int]:
    """Lock the save and bring it up to the server clock. Returns (save, offline seconds simulated)."""
    c = tycoon()
    save = await session.get(TycoonSave, user.id, with_for_update=True)
    if save is None:
        state = ts.new_state(c, secrets.randbits(32))
        state["last"] = ts.derive(c, state)
        save = TycoonSave(user_id=user.id, state=state, epoch=datetime.now(UTC), version=0)
        session.add(save)
        await session.flush()
        return save, 0
    return save, 0


def _catch_up(save: TycoonSave, to_tick: int) -> int:
    c = tycoon()
    state = save.state
    cap = int(c.tuning["offline_cap"])
    if to_tick - state["t"] > cap:
        # Idle too long: simulate only the cap and move the clock so now == t + cap.
        save.epoch = datetime.now(UTC) - timedelta(seconds=state["t"] + cap)
        to_tick = state["t"] + cap
    gap = max(0, to_tick - state["t"])
    if gap:
        save.state = ts.advance(c, state, to_tick)
    return gap


async def _finish(session: SessionDep, user: CurrentUser, save: TycoonSave, concepts: list[str]) -> list[str]:
    save.version += 1
    new = await unlock(session, user.id, concepts, "chaos")
    s = save.state
    await submit_score(session, user.id, "chaos", "peak_rps", float(max(s["best_rps"], s["peak_rps"])), {"prestige": s["prestige"], "era": s["era"]})
    await session.commit()
    return new


def _out(save: TycoonSave, **extra) -> dict:
    return {"state": save.state, "version": save.version, "server_tick": save.state["t"], **extra}


@router.get("")
async def get_tycoon(session: SessionDep, user: CurrentUser) -> dict:
    save, _ = await _load(session, user)
    offline = _catch_up(save, _now_tick(save))
    new = await _finish(session, user, save, tycoon().eras[0].concepts)
    return _out(save, offline_seconds=offline, new_concepts=new, content=tycoon().model_dump())


@router.post("/sync")
async def sync(body: SyncIn, session: SessionDep, user: CurrentUser) -> dict:
    save, _ = await _load(session, user)
    _catch_up(save, min(max(body.at, save.state["t"]), _now_tick(save) + CLOCK_SLACK))
    await _finish(session, user, save, [])
    return _out(save)


@router.post("/action")
async def action(body: ActionIn, session: SessionDep, user: CurrentUser) -> dict:
    save, _ = await _load(session, user)
    now = _now_tick(save)
    if body.at < save.state["t"] or body.at > now + CLOCK_SLACK:
        _catch_up(save, now)
        await session.commit()
        raise HTTPException(status.HTTP_409_CONFLICT, "Your game clock drifted. Resyncing…")
    _catch_up(save, body.at)
    try:
        state, concepts = ts.apply(tycoon(), save.state, body.action)
    except ts.TycoonError as exc:
        await session.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    save.state = state
    new = await _finish(session, user, save, concepts)
    return _out(save, new_concepts=new)
