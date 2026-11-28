import { AnimatePresence, motion } from "motion/react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { gsap, isReduced } from "../../anim/motion";
import { api, ApiError } from "../../lib/api";
import type { FinalBoss, StoryView, Tactic, Tier } from "../../lib/types";
import { useUi } from "../../lib/ui";
import type { PipeState } from "./BottleneckScene";

const BottleneckScene = lazy(() => import("./BottleneckScene"));
const TIERS: Tier[] = ["edge", "app", "cache", "db", "async", "network", "team"];
const LABEL: Record<Tier, string> = {
  edge: "Front door", app: "App servers", cache: "Caches", db: "Databases", async: "Queues", network: "Region links", team: "The team",
};
const NEEDS: Record<string, string> = {
  reserve_capacity: "a capacity reserve (Act III eve)", cells: "cells (Blast Radius)", priority_shedding: "priority classes (Who Waits?)",
  feature_flags: "feature flags (The Dark Launch)",
};
const RESULT_COPY = {
  victory: "You stayed ahead of the Big Bottleneck.",
  pyrrhic: "Beacon held, barely, while the Bottleneck squeezed.",
  defeat: "The Big Bottleneck found a gap you couldn't widen in time.",
};
const pct = (u: number | null | undefined) => (u == null ? "?" : `${Math.round(u * 100)}%`);

/** Act III boss: four rounds of Hypergrowth. Each round you make one move; the bottleneck moves too. */
export function FinalBattle({ view, onView, onFinish, busy }: { view: StoryView; onView: (v: StoryView) => void; onFinish: () => void; busy: boolean }) {
  const boss = view.boss as FinalBoss & { hint?: Tier };
  const tactics = view.act.tactics;
  const reduced = isReduced();
  const { say } = useUi();
  const [pick, setPick] = useState<Tactic | null>(null);
  const [target, setTarget] = useState<Tier | null>(null);
  const [sending, setSending] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const over = boss.result !== null;
  const last = boss.log[boss.log.length - 1];

  // What the pipe shows: next round's strain while fighting, the final round once it's over.
  const shown = over ? last?.util : boss.preview;
  const pipe: PipeState = useMemo(() => {
    const open = TIERS.map((t) => (shown?.[t] == null ? null : 1 / (shown[t] as number)));
    let narrowest: number | null = null;
    if (boss.traced && shown) narrowest = TIERS.indexOf(TIERS.reduce((a, b) => ((shown[a] ?? 0) >= (shown[b] ?? 0) ? a : b)));
    else if (over && boss.weakest) narrowest = TIERS.indexOf(boss.weakest);
    else if (boss.hint) narrowest = TIERS.indexOf(boss.hint);
    return { open, narrowest: narrowest ?? 1, ghost: narrowest === null };
  }, [shown, boss.traced, boss.hint, boss.weakest, over]);

  useEffect(() => {
    if (!last || !stage.current || reduced) return;
    gsap.fromTo(stage.current, { boxShadow: `0 0 0 0 rgb(255 79 154 / 0)` }, {
      boxShadow: last.served < 0.9 ? "0 0 60px 6px rgb(255 79 154 / 0.55)" : "0 0 40px 4px rgb(63 224 197 / 0.45)", duration: 0.35, yoyo: true, repeat: 1,
    });
  }, [boss.log.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function play() {
    if (!pick || (pick.targeted && !target)) return;
    setSending(true);
    try {
      const v = await api<StoryView>("/api/story/move", { method: "POST", json: { tactic: pick.id, target: pick.targeted ? target : null } });
      onView(v);
      setPick(null);
      setTarget(null);
    } catch (e) {
      say(e instanceof ApiError ? e.message : "That move didn't go through. Try again.");
    } finally {
      setSending(false);
    }
  }

  const demand = over ? null : boss.demand[boss.round] * boss.demand_mult * (boss.degrade_left > 0 ? 0.88 : 1);
  return (
    <section className="boss final" aria-label="Boss battle: The Big Bottleneck">
      <div className="boss-stage final-stage" ref={stage}>
        <Suspense fallback={null}><BottleneckScene state={pipe} reduced={reduced} /></Suspense>
        <div className="boss-hud">
          <span className="wave">{over ? "The Conjunction is over" : `Round ${boss.round + 1} of ${boss.rounds}: Hypergrowth`}</span>
          {demand !== null && <span className="rps">{demand.toFixed(2)}× <small>normal traffic</small></span>}
          {last && <span className={`served ${last.served < 0.75 ? "bad" : last.served < 0.93 ? "meh" : ""}`}>{Math.round(last.served * 100)}% served last round</span>}
        </div>
      </div>

      <div className="tier-row" role="radiogroup" aria-label="Target tier">
        {TIERS.map((t, i) => {
          const u = shown?.[t];
          const narrow = pipe.narrowest === i && !pipe.ghost;
          const selectable = !!pick?.targeted && !over;
          return (
            <button key={t} role="radio" aria-checked={target === t} disabled={!selectable}
              className={`tier ${narrow ? "narrow" : ""} ${target === t ? "picked" : ""} ${u == null ? "fog" : u > 1 ? "over" : u > 0.9 ? "warm" : ""}`}
              onClick={() => setTarget(t)}>
              <span className="tier-name">{LABEL[t]}</span>
              <span className="tier-util">{pct(u)}</span>
            </button>
          );
        })}
      </div>
      {!boss.traced && !over && (
        <p className="fog-note">
          Without distributed tracing you can only see the symptom: users waiting at the app servers.
          {boss.hint ? ` Your game-day rehearsal showed the next squeeze lands on the ${LABEL[boss.hint].toLowerCase()}.` : " The real cause could be anywhere behind them."}
        </p>
      )}

      {!over && (
        <div className="tactics">
          <ul>
            {tactics.map((t) => {
              const left = boss.uses[t.id] ?? 0;
              return (
                <li key={t.id}>
                  <button className={`tactic ${pick?.id === t.id ? "picked" : ""}`} disabled={left <= 0 || busy || sending} aria-pressed={pick?.id === t.id}
                    onClick={() => { setPick(t); if (!t.targeted) setTarget(null); }}>
                    <strong>{t.name}</strong> <span className="uses">{t.id === "hold" ? "" : `${left} left`}</span>
                    <span className="blurb">{t.blurb}</span>
                  </button>
                </li>
              );
            })}
            {view.act.locked_tactics.map((t) => (
              <li key={t.name}><span className="tactic locked"><strong>{t.name}</strong><span className="blurb">Needs {t.requires.map((r) => NEEDS[r] ?? r).join(", ")}.</span></span></li>
            ))}
          </ul>
          <button className="btn" onClick={play} disabled={!pick || (pick.targeted && !target) || sending}>
            {pick ? (pick.targeted ? (target ? `${pick.name}: ${LABEL[target].toLowerCase()}` : "Pick a tier above") : pick.name) : "Choose a move"}
          </button>
        </div>
      )}

      <AnimatePresence>
        {boss.log.length > 0 && (
          <motion.ol className="round-log" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {boss.log.map((r) => {
              const t = tactics.find((x) => x.id === r.tactic);
              return (
                <motion.li key={r.round} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}>
                  <span className="muted">Round {r.round + 1}</span> {t?.name ?? r.tactic}{r.target ? ` (${LABEL[r.target as Tier].toLowerCase()})` : ""}.
                  {" "}{r.narrowest ? `It squeezed the ${LABEL[r.narrowest].toLowerCase()} at ${pct(r.util[r.narrowest])}.` : "Something squeezed. You couldn't see what."}
                  {" "}<strong>{Math.round(r.served * 100)}% served.</strong>
                </motion.li>
              );
            })}
          </motion.ol>
        )}
      </AnimatePresence>

      {over && boss.result && (
        <motion.div className={`boss-result r-${boss.result}`} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <h2>{RESULT_COPY[boss.result]}</h2>
          <p>Average served across the Conjunction: <strong>{Math.round((boss.avg_served ?? 0) * 100)}%</strong>. Every time you widened one tier, the squeeze moved to the next narrowest. At the end it was your <strong>{boss.weakest_name}</strong>.</p>
          <button className="btn" onClick={onFinish} disabled={busy} autoFocus>See what happens next</button>
        </motion.div>
      )}
    </section>
  );
}
