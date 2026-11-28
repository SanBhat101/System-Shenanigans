// Shapes returned by the FastAPI backend (backend/app/routes/*).

export type Metric = "speed" | "throughput" | "consistency" | "availability" | "budget" | "maintainability" | "morale";
export const METRICS: Metric[] = ["speed", "throughput", "consistency", "availability", "budget", "maintainability", "morale"];

export interface Line { speaker: string; text: string }
export interface StoryComponent { id: string; name: string; tier: "edge" | "app" | "cache" | "data" | "async"; capacity: number; blurb: string }
export interface Wave { rps: number; midnight: boolean; util: Record<"app" | "db" | "replica" | "workers", number>; served: number }
export type Result = "victory" | "pyrrhic" | "defeat";
export interface BossResult {
  boss: "thundering_herd"; waves: Wave[]; avg_served: number; result: Result;
  weakest: string; weakest_name: string; peak_util: Record<string, number>;
}
export interface PartitionPhase { id: string; label: string; served: number; integrity: number; blame: string }
export interface PartitionBoss {
  boss: "split_brain"; phases: PartitionPhase[]; avg_served: number; avg_integrity: number; score: number;
  result: Result; weakest: string; weakest_name: string;
}
export type Tier = "edge" | "app" | "cache" | "db" | "async" | "network" | "team";
export interface FinalRound { round: number; tactic: string; target: string | null; util: Record<Tier, number | null>; narrowest: Tier | null; served: number }
export interface FinalBoss {
  boss: "big_bottleneck"; round: number; rounds: number; demand: number[]; cap?: Record<Tier, number>;
  demand_mult: number; degrade_left: number; traced: boolean; foresight: boolean; uses: Record<string, number>;
  log: FinalRound[]; preview: Record<Tier, number | null> | null; result: Result | null;
  avg_served?: number; weakest?: Tier; weakest_name?: string; peak_util?: Record<Tier, number>; hint?: Tier;
}
export type AnyBoss = BossResult | PartitionBoss | FinalBoss;
export interface Tactic { id: string; name: string; blurb: string; requires: string[]; uses: number; targeted: boolean }
export interface StoryView {
  act: {
    id: string; order: number; title: string; subtitle: string; components: StoryComponent[];
    next: { id: string; title: string } | null; tactics: Tactic[]; locked_tactics: { name: string; requires: string[] }[];
    tiers: Record<Tier, string> | null;
  };
  acts: { id: string; order: number; title: string; reached: boolean }[];
  scene: {
    id: string; kind: "dialog" | "boss" | "ending"; title: string; backdrop: string; lines: Line[]; concepts: string[];
    choices: { id: string; text: string; faction: "order" | "syndicate" | "neutral" }[];
    result: Result | null; cliffhanger: Line[];
  };
  metrics: Record<Metric, number>;
  architecture: Record<string, number>;
  boss: AnyBoss | null;
  step: number;
  runs_completed: number;
  health: number | null;
}
export interface ChooseOut {
  outcome: string; effects: Partial<Record<Metric, number>>; added: Record<string, number>;
  faction: string; new_concepts: string[]; view: StoryView;
}

export interface CaseSummary { id: string; order: number; title: string; tagline: string; concepts: string[]; best_stars: number; unlocked: boolean }
export interface Artifact { id: string; name: string; kind: string; local?: string; prod?: string; clue?: string | null; revealed?: boolean }
export interface CaseView {
  id: string; order: number; title: string; tagline: string; reporter: string; ticket: string;
  symptom_local: string; symptom_prod: string; par_inspections: number;
  artifacts: Artifact[]; causes: { id: string; text: string }[]; fixes: { id: string; text: string }[];
  attempts: number; solved: boolean; stars: number; best_stars: number;
  explanation: string | null; solution: { cause: string; fix: string } | null;
}
export interface SolveOut { solved: boolean; cause_ok: boolean; fix_ok: boolean; quip?: string; new_concepts: string[]; case: CaseView }

export interface Concept {
  id: string; name: string; category: string; modes: string[]; unlocked: boolean;
  summary: string | null; detail: string | null; source_mode: string | null; unlocked_at: string | null;
}

export interface LeaderRow { rank: number; name: string; avatar_seed: string; score: number; meta: Record<string, unknown>; me: boolean }
export interface Board { mode: string; board: string; entries: LeaderRow[]; me: { score: number | null; rank: number | null } }

export interface Summary {
  bottleneck: { started: boolean; step: number; runs_completed: number; act: number; acts: number };
  womm: { solved: number; total: number; stars: number; max_stars: number };
  chaos: { started: boolean; era: number; prestige: number; best_rps: number };
  codex: { unlocked: number; total: number };
}
