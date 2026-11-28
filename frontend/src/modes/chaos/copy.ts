import type { LogEntry, TycoonContent } from "../../sim/tycoonSim";

export const RESOURCE_LABEL = { compute: "Compute", memory: "Memory", storage: "Storage", bandwidth: "Bandwidth", demand: "Demand" } as const;

export function logText(c: TycoonContent, e: LogEntry): { text: string; tone: "bad" | "good" | "info" } {
  const inc = c.incidents.find((i) => i.id === e.id);
  const mig = c.migrations.find((m) => m.id === e.id);
  switch (e.e) {
    case "incident": return { text: `${inc?.name}: ${inc?.blurb}`, tone: "bad" };
    case "recovered": return { text: `Recovered from ${inc?.name?.toLowerCase()}.`, tone: "good" };
    case "hotfix": return { text: `Hotfixed ${inc?.name?.toLowerCase()} by hand. It worked, and added tech debt.`, tone: "info" };
    case "experiment_passed": return { text: `Chaos experiment passed: ${inc?.name?.toLowerCase()} was absorbed. Revenue bonus +3%.`, tone: "good" };
    case "experiment_failed": return { text: `Chaos experiment found a weakness: no defence against ${inc?.name?.toLowerCase()}. ${inc?.lesson}`, tone: "bad" };
    case "migrating": return { text: `${mig?.name} migration started.`, tone: "info" };
    case "migrated": return { text: `${mig?.name} migration finished. Legacy hardware retired.`, tone: "good" };
    case "rollback": return { text: "The canary got sick. Migration rolled back; try again.", tone: "bad" };
    case "era": return { text: `Welcome to era ${e.v}: ${c.eras.find((x) => x.id === e.v)?.name}. Older hardware is now legacy.`, tone: "good" };
    case "replatformed": return { text: `Re-platformed. +${e.v} Architecture Insight.`, tone: "good" };
    default: return { text: e.e, tone: "info" };
  }
}
