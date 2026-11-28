"""Pydantic shapes for the versioned JSON content. Loaded and cross-checked once at startup."""

from typing import Literal

from pydantic import BaseModel, Field

Mode = Literal["bottleneck", "womm", "chaos"]


class Concept(BaseModel):
    id: str
    name: str
    category: str
    summary: str
    detail: str
    modes: list[Mode]


# ---------- The Great Bottleneck ----------

METRICS = ("speed", "throughput", "consistency", "availability", "budget", "maintainability", "morale")


class Line(BaseModel):
    speaker: str
    text: str


class Choice(BaseModel):
    id: str
    text: str
    outcome: str
    effects: dict[str, int] = Field(default_factory=dict)
    add: dict[str, int] = Field(default_factory=dict)
    remove: list[str] = Field(default_factory=list)
    flags: list[str] = Field(default_factory=list)
    requires: list[str] = Field(default_factory=list)
    forbids: list[str] = Field(default_factory=list)
    next: str
    faction: Literal["order", "syndicate", "neutral"] = "neutral"


class Scene(BaseModel):
    id: str
    kind: Literal["dialog", "boss", "ending"]
    title: str
    backdrop: str = "station"
    lines: list[Line]
    concepts: list[str] = Field(default_factory=list)
    choices: list[Choice] = Field(default_factory=list)
    # boss scenes
    boss: str | None = None
    on_victory: str | None = None
    on_pyrrhic: str | None = None
    on_defeat: str | None = None
    # ending scenes
    result: Literal["victory", "pyrrhic", "defeat"] | None = None
    cliffhanger: list[Line] = Field(default_factory=list)


class StoryComponent(BaseModel):
    id: str
    name: str
    tier: Literal["edge", "app", "cache", "data", "async"]
    capacity: float
    blurb: str


class Tactic(BaseModel):
    """A move in an interactive boss fight. Effects live in story_engine.TACTIC_EFFECTS, keyed by id."""

    id: str
    name: str
    blurb: str
    requires: list[str] = Field(default_factory=list)
    uses: int = 1
    targeted: bool = False


class Act(BaseModel):
    id: str
    order: int = 1
    title: str
    subtitle: str
    next_act: str | None = None
    # carry=True: the act starts from the previous act's end state (start_metrics blended in, start_architecture added)
    carry: bool = False
    tactics: list[Tactic] = Field(default_factory=list)
    start: str
    start_metrics: dict[str, int]
    start_architecture: dict[str, int]
    components: list[StoryComponent]
    scenes: list[Scene]


# ---------- Works On My Machine ----------


class Artifact(BaseModel):
    id: str
    name: str
    kind: Literal["env", "file", "logs", "network", "clock", "deps", "topology", "build"]
    local: str
    prod: str
    clue: str | None = None  # revealed when inspected; None = red herring


class Option(BaseModel):
    id: str
    text: str


class Case(BaseModel):
    id: str
    order: int
    title: str
    tagline: str
    reporter: str
    ticket: str
    symptom_local: str
    symptom_prod: str
    artifacts: list[Artifact]
    causes: list[Option]
    fixes: list[Option]
    solution_cause: str
    solution_fix: str
    wrong_cause_quip: str
    wrong_fix_quip: str
    explanation: str
    par_inspections: int
    concepts: list[str]


# ---------- Chaos Monkey Inc. ----------

RESOURCES = ("compute", "memory", "storage", "bandwidth")
INCIDENT_KEYS = ("compute", "memory", "storage", "bandwidth", "demand", "served", "revenue", "upkeep")
BONUS_KEYS = ("compute", "memory", "storage", "bandwidth", "upkeep", "revenue", "growth", "debt", "eng")


class TComponent(BaseModel):
    id: str
    name: str
    era: int
    cost: float
    growth: float = 1.15
    provides: dict[str, float]
    upkeep: float
    blurb: str
    concepts: list[str] = Field(default_factory=list)


class TUpgrade(BaseModel):
    id: str
    name: str
    era: int
    cost: float
    growth: float = 3.0
    max_level: int = 1
    blurb: str
    mitigates: str | None = None
    # Per-level multipliers: value v at level L multiplies that quantity by (1 + v*L). Keys: BONUS_KEYS.
    bonus: dict[str, float] = Field(default_factory=dict)
    concepts: list[str] = Field(default_factory=list)


class TEra(BaseModel):
    id: int
    name: str
    tagline: str
    unlock_cost: float
    unlock_lifetime: float
    market: float  # addressable users: growth slows logistically as users approach it
    locked: bool = False
    concepts: list[str] = Field(default_factory=list)


class TIncident(BaseModel):
    id: str
    name: str
    duration: int
    mitigated_duration: int
    mitigated_by: str
    resolve_cost: float
    era: int = 1  # random pool only draws incidents from the current era or earlier
    # Multipliers while active. Keys: INCIDENT_KEYS.
    effect: dict[str, float]
    mitigated_effect: dict[str, float] = Field(default_factory=dict)
    random: bool = True
    blurb: str
    lesson: str
    concepts: list[str] = Field(default_factory=list)


class TMigration(BaseModel):
    id: str
    name: str
    duration: int
    eng_cost: float
    eng_cost_per_unit: float
    outage: int
    trust_hit: float
    upkeep_mult: float
    rollback_chance: float
    blurb: str
    concepts: list[str] = Field(default_factory=list)


class TycoonContent(BaseModel):
    tuning: dict[str, float]
    components: list[TComponent]
    upgrades: list[TUpgrade]
    eras: list[TEra]
    incidents: list[TIncident]
    migrations: list[TMigration]
