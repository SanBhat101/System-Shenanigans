import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type { Concept } from "../lib/types";
import "./codex.css";

const MODE_NAME: Record<string, string> = { bottleneck: "The Great Bottleneck", womm: "Works On My Machine", chaos: "Chaos Monkey Inc." };

export default function Codex() {
  const [data, setData] = useState<{ total: number; unlocked: number; concepts: Concept[] } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  useEffect(() => { api<typeof data>("/api/codex").then(setData); }, []);

  const groups = useMemo(() => {
    const g = new Map<string, Concept[]>();
    for (const c of data?.concepts ?? []) {
      if (filter !== "all" && !c.modes.includes(filter)) continue;
      g.set(c.category, [...(g.get(c.category) ?? []), c]);
    }
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [data, filter]);

  if (!data) return <main className="page muted">Opening the Codex…</main>;
  return (
    <main className="page codex">
      <header className="codex-head">
        <h1>Codex</h1>
        <p className="muted">Every system design concept you've met, from any mode. {data.unlocked} of {data.total} unlocked.</p>
        <div className="codex-progress" aria-hidden><span style={{ width: `${(data.unlocked / data.total) * 100}%` }} /></div>
        <div className="tabs codex-filter" role="tablist" aria-label="Filter by mode">
          {["all", "bottleneck", "womm", "chaos"].map((m) => (
            <button key={m} role="tab" aria-selected={filter === m} onClick={() => setFilter(m)}>{m === "all" ? "All modes" : MODE_NAME[m]}</button>
          ))}
        </div>
      </header>
      {groups.map(([cat, items]) => (
        <section key={cat} className="codex-group">
          <h2>{cat}</h2>
          <ul>
            {items.map((c) => (
              <li key={c.id} className={c.unlocked ? "" : "locked"}>
                <button onClick={() => c.unlocked && setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id} disabled={!c.unlocked}>
                  <strong>{c.name}</strong>
                  <span>{c.unlocked ? c.summary : `Found in ${c.modes.map((m) => MODE_NAME[m]).join(" and ")}`}</span>
                </button>
                <AnimatePresence initial={false}>
                  {open === c.id && (
                    <motion.div className="codex-detail" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                      <p>{c.detail}</p>
                      <p className="muted">First learned in {MODE_NAME[c.source_mode ?? ""]}.</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
