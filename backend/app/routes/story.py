from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from app.auth.deps import CurrentUser, SessionDep
from app.content.loader import act1, acts
from app.content.schemas import Act
from app.engines import story_engine as se
from app.models import StorySave
from app.services import submit_score, unlock

router = APIRouter(prefix="/api/story", tags=["story"])


class ChooseIn(BaseModel):
    scene_id: str
    choice_id: str


class MoveIn(BaseModel):
    tactic: str
    target: str | None = None


class RestartIn(BaseModel):
    act: str | None = None


def board_for(act: Act) -> str:
    return "health" if act.id == "act1" else f"health_{act.id}"


def _act(save: StorySave) -> Act:
    return acts().get(save.act) or act1()


def _run(save: StorySave) -> se.Run:
    return se.Run(save.scene_id, save.metrics, save.architecture, save.flags, save.history, save.boss, save.act)


def _store(save: StorySave, run: se.Run) -> None:
    save.scene_id, save.metrics, save.architecture = run.scene_id, run.metrics, run.architecture
    save.flags, save.history, save.boss, save.act = run.flags, run.history, run.boss, run.act


def _checkpoint(save: StorySave, run: se.Run) -> None:
    save.checkpoints = {**(save.checkpoints or {}), run.act: {"metrics": run.metrics, "architecture": run.architecture, "flags": run.flags}}


def _fill(text: str, run: se.Run) -> str:
    return text.replace("{weakest}", run.boss.get("weakest_name", "weakest link") if run.boss else "weakest link")


def view(save: StorySave) -> dict:
    act = _act(save)
    run = _run(save)
    scene = next(s for s in act.scenes if s.id == run.scene_id)
    all_acts = list(acts().values())
    components = [c.model_dump() for a in all_acts if a.order <= act.order for c in a.components]
    nxt = acts().get(act.next_act) if act.next_act else None
    f = set(run.flags)
    boss = se.public_boss(run.boss)
    return {
        "act": {
            "id": act.id, "order": act.order, "title": act.title, "subtitle": act.subtitle, "components": components,
            "next": {"id": nxt.id, "title": nxt.title} if nxt else None,
            "tactics": [t.model_dump() for t in act.tactics if set(t.requires) <= f],
            "locked_tactics": [{"name": t.name, "requires": t.requires} for t in act.tactics if not set(t.requires) <= f],
            "tiers": se.FINAL_TIERS if act.tactics else None,
        },
        "acts": [{"id": a.id, "order": a.order, "title": a.title, "reached": a.id == "act1" or a.id in (save.checkpoints or {})} for a in all_acts],
        "scene": {
            "id": scene.id,
            "kind": scene.kind,
            "title": scene.title,
            "backdrop": scene.backdrop,
            "lines": [ln.model_dump() for ln in scene.lines],
            "concepts": scene.concepts,
            "choices": [{"id": c.id, "text": c.text, "faction": c.faction} for c in se.available(scene, run.flags)],
            "result": scene.result,
            "cliffhanger": [{"speaker": ln.speaker, "text": _fill(ln.text, run)} for ln in scene.cliffhanger],
        },
        "metrics": run.metrics,
        "architecture": run.architecture,
        "boss": boss,
        "step": len([h for h in run.history if "choice" in h]),
        "runs_completed": save.runs_completed,
        "health": se.health_score(run) if scene.kind == "ending" else None,
    }


async def _load(session: SessionDep, user: CurrentUser) -> StorySave:
    save = await session.get(StorySave, user.id, with_for_update=True)
    if save is None:
        act = act1()
        run = se.new_run(act)
        save = StorySave(user_id=user.id, act=act.id, runs_completed=0, checkpoints={})
        _store(save, run)
        session.add(save)
        await session.flush()
    return save


def _conflict(exc: se.StoryError) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, str(exc))


@router.get("")
async def get_story(session: SessionDep, user: CurrentUser) -> dict:
    save = await _load(session, user)
    await session.commit()
    return view(save)


@router.post("/choose")
async def choose(body: ChooseIn, session: SessionDep, user: CurrentUser) -> dict:
    save = await _load(session, user)
    act = _act(save)
    try:
        run = se.choose(act, _run(save), body.scene_id, body.choice_id)
    except se.StoryError as exc:
        raise _conflict(exc) from exc
    scene = next(s for s in act.scenes if s.id == body.scene_id)
    choice = next(c for c in scene.choices if c.id == body.choice_id)
    _store(save, run)
    new_concepts = await unlock(session, user.id, scene.concepts, "bottleneck")
    await session.commit()
    return {
        "outcome": choice.outcome,
        "effects": choice.effects,
        "added": choice.add,
        "faction": choice.faction,
        "new_concepts": new_concepts,
        "view": view(save),
    }


@router.post("/move")
async def move(body: MoveIn, session: SessionDep, user: CurrentUser) -> dict:
    """One round of an interactive boss fight."""
    save = await _load(session, user)
    try:
        run = se.final_move(_act(save), _run(save), body.tactic, body.target)
    except se.StoryError as exc:
        raise _conflict(exc) from exc
    _store(save, run)
    await session.commit()
    return view(save)


@router.post("/resolve")
async def resolve(session: SessionDep, user: CurrentUser) -> dict:
    save = await _load(session, user)
    act = _act(save)
    boss_scene = next(s for s in act.scenes if s.id == save.scene_id)
    try:
        run = se.resolve_boss(act, _run(save))
    except se.StoryError as exc:
        raise _conflict(exc) from exc
    _store(save, run)
    save.runs_completed += 1
    new_concepts = await unlock(session, user.id, boss_scene.concepts, "bottleneck")
    v = view(save)
    await submit_score(session, user.id, "bottleneck", board_for(act), v["health"], {"result": run.boss["result"], "weakest": run.boss["weakest"]})
    await session.commit()
    return {"new_concepts": new_concepts, "view": v}


@router.post("/next-act")
async def next_act(session: SessionDep, user: CurrentUser) -> dict:
    save = await _load(session, user)
    act = _act(save)
    scene = next(s for s in act.scenes if s.id == save.scene_id)
    if scene.kind != "ending" or not act.next_act:
        raise HTTPException(status.HTTP_409_CONFLICT, "Finish this act first.")
    try:
        run = se.carry_into(_run(save), acts()[act.next_act])
    except se.StoryError as exc:
        raise _conflict(exc) from exc
    _store(save, run)
    _checkpoint(save, run)
    await session.commit()
    return view(save)


@router.post("/restart")
async def restart(session: SessionDep, user: CurrentUser, body: RestartIn | None = None) -> dict:
    """Replay an act from its starting checkpoint (default: the current act). Act I always starts fresh."""
    save = await _load(session, user)
    act_id = (body.act if body and body.act else None) or save.act
    if act_id not in acts():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such act.")
    act = acts()[act_id]
    if act.id == "act1" or not act.carry:
        run = se.new_run(act)
    else:
        cp = (save.checkpoints or {}).get(act.id)
        if cp is None:
            raise HTTPException(status.HTTP_409_CONFLICT, "You haven't reached that act yet.")
        run = se.Run(act.start, dict(cp["metrics"]), dict(cp["architecture"]), list(cp["flags"]), [], None, act.id)
    _store(save, run)
    await session.commit()
    return view(save)
