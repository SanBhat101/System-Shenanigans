import { lazy, Suspense, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useReducedMotion } from "../anim/motion";
import { api } from "../lib/api";
import type { Summary } from "../lib/types";
import { MODES, type ModeId } from "./modes";
import "./hub.css";

const HubScene = lazy(() => import("./HubScene"));

function progressLine(id: ModeId, s: Summary | null): string {
  if (!s) return " ";
  if (id === "bottleneck")
    return !s.bottleneck.started || (!s.bottleneck.step && s.bottleneck.act === 1 && !s.bottleneck.runs_completed) ? "Not started"
      : `Act ${["", "I", "II", "III"][s.bottleneck.act] ?? s.bottleneck.act} of ${["", "I", "II", "III"][s.bottleneck.acts] ?? s.bottleneck.acts}${s.bottleneck.step ? `, decision ${s.bottleneck.step + 1}` : ""}`;
  if (id === "womm") return s.womm.solved ? `${s.womm.solved} of ${s.womm.total} cases closed, ${s.womm.stars}/${s.womm.max_stars} stars` : `${s.womm.total} cases waiting`;
  return s.chaos.started ? `Era ${s.chaos.era}, best ${Math.round(s.chaos.best_rps).toLocaleString()} req/s${s.chaos.prestige ? `, re-platformed ${s.chaos.prestige}×` : ""}` : "Garage is empty";
}

export default function Hub() {
  const reduced = useReducedMotion();
  const nav = useNavigate();
  const [active, setActive] = useState<ModeId | null>(null);
  const [flyTo, setFlyTo] = useState<ModeId | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  useEffect(() => { api<Summary>("/api/me/summary").then(setSummary).catch(() => {}); }, []);

  const go = (id: ModeId) => { setActive(id); setFlyTo(id); };
  const arrive = () => { if (flyTo) nav(MODES.find((m) => m.id === flyTo)!.path); };

  return (
    <main className="hub">
      <div className="hub-canvas">
        <Suspense fallback={null}>
          <HubScene active={active} flyTo={flyTo} reduced={reduced} onPick={go} onArrive={arrive} />
        </Suspense>
      </div>
      <div className="hub-overlay">
        <header className="hub-head">
          <h1>The Ops Deck</h1>
          <p>Pick a docking bay. Everything you learn lands in the shared Codex{summary ? `, ${summary.codex.unlocked} of ${summary.codex.total} entries so far` : ""}.</p>
        </header>
        <ul className="bays">
          {MODES.map((m) => (
            <li key={m.id}>
              <button className="bay" style={{ ["--c" as string]: m.color }} aria-current={active === m.id}
                onMouseEnter={() => setActive(m.id)} onFocus={() => setActive(m.id)} onMouseLeave={() => !flyTo && setActive(null)}
                onClick={() => go(m.id)}>
                <span className="bay-kind">{m.kind}</span>
                <span className="bay-name">{m.name}</span>
                <span className="bay-pitch">{m.pitch}</span>
                <span className="bay-progress">{progressLine(m.id, summary)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
