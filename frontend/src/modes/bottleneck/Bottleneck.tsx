import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { gsap, isReduced } from "../../anim/motion";
import { api, ApiError } from "../../lib/api";
import type { BossResult, ChooseOut, Metric, PartitionBoss, StoryView } from "../../lib/types";
import { useUi } from "../../lib/ui";
import { ArchDiagram } from "./ArchDiagram";
import { BossBattle } from "./BossBattle";
import { Dialog } from "./Dialog";
import { Ending } from "./Ending";
import { FinalBattle } from "./FinalBattle";
import { PartitionBattle } from "./PartitionBattle";
import { Metrics, METRIC_LABEL } from "./Metrics";
import "./bottleneck.css";

type Phase = "intro" | "dialog" | "outcome" | "boss" | "ending";

function phaseFor(v: StoryView): Phase {
  return v.scene.kind === "boss" ? "boss" : v.scene.kind === "ending" ? "ending" : "dialog";
}

function ActCard({ view, onBegin }: { view: StoryView; onBegin: () => void }) {
  const carried = view.act.order > 1;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || isReduced()) return;
    const chars = ref.current.querySelectorAll(".ch");
    const tl = gsap.timeline();
    tl.from(chars, { opacity: 0, y: 40, rotateX: -90, stagger: 0.035, duration: 0.7, ease: "back.out(1.8)" })
      .from(ref.current.querySelectorAll(".act-sub, .act-begin"), { opacity: 0, y: 12, stagger: 0.2, duration: 0.6 }, "-=0.2");
    return () => { tl.revert(); };
  }, []);
  return (
    <div className="act-card" ref={ref}>
      <h1 aria-label={view.act.title}>
        {view.act.title.split(" ").map((w, wi) => (
          <span key={wi} className="word" aria-hidden>
            {[...w].map((c, i) => <span key={i} className="ch">{c}</span>)}
          </span>
        ))}
      </h1>
      <p className="act-sub">{view.act.subtitle}</p>
      {carried && <p className="act-carry">Beacon carries everything you built in the last act: its architecture, its scars and its habits.</p>}
      <button className="btn act-begin" onClick={onBegin} autoFocus>Begin</button>
    </div>
  );
}

export default function Bottleneck() {
  const [view, setView] = useState<StoryView | null>(null);
  const [phase, setPhase] = useState<Phase>("dialog");
  const [linesDone, setLinesDone] = useState(false);
  const [outcome, setOutcome] = useState<ChooseOut | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { say, unlocked } = useUi();

  useEffect(() => {
    api<StoryView>("/api/story").then((v) => {
      setView(v);
      setPhase(v.step === 0 && v.scene.kind === "dialog" ? "intro" : phaseFor(v));
    }).catch((e) => setError(e instanceof ApiError ? e.message : "Can't reach the relay. Check that the server is running."));
  }, []);

  const onLinesDone = useCallback(() => setLinesDone(true), []);

  async function choose(choiceId: string) {
    if (!view) return;
    setBusy(true);
    try {
      const r = await api<ChooseOut>("/api/story/choose", { method: "POST", json: { scene_id: view.scene.id, choice_id: choiceId } });
      setOutcome(r);
      setFresh(Object.keys(r.added).filter((k) => !(view.architecture[k] > 0)));
      setView({ ...r.view, scene: view.scene, step: view.step });
      unlocked(r.new_concepts);
      setPhase("outcome");
    } catch (e) {
      say(e instanceof ApiError ? e.message : "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function proceed() {
    if (!outcome) return;
    setView(outcome.view);
    setOutcome(null);
    setLinesDone(false);
    setPhase(phaseFor(outcome.view));
  }

  async function resolve() {
    setBusy(true);
    try {
      const r = await api<{ new_concepts: string[]; view: StoryView }>("/api/story/resolve", { method: "POST" });
      unlocked(r.new_concepts);
      setView(r.view);
      setPhase("ending");
    } catch (e) {
      say(e instanceof ApiError ? e.message : "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function restart(act?: string) {
    setBusy(true);
    try {
      const v = await api<StoryView>("/api/story/restart", { method: "POST", json: { act: act ?? null } });
      setView(v); setFresh([]); setLinesDone(false); setPhase("intro");
    } catch (e) {
      say(e instanceof ApiError ? e.message : "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function nextAct() {
    setBusy(true);
    try {
      const v = await api<StoryView>("/api/story/next-act", { method: "POST" });
      setView(v); setFresh([]); setLinesDone(false); setPhase("intro");
    } catch (e) {
      say(e instanceof ApiError ? e.message : "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <main className="page"><p className="error-box" role="alert">{error}</p></main>;
  if (!view) return <main className="page muted">Opening a channel to Outpost Kel…</main>;
  if (phase === "intro") return <main className="bn bn-intro"><ActCard view={view} onBegin={() => setPhase("dialog")} /></main>;

  const herd = view.boss?.boss === "thundering_herd" ? (view.boss as BossResult) : null;
  const util = herd && phase !== "dialog" ? { app: herd.peak_util.app, db: herd.peak_util.db, replica: herd.peak_util.replica, workers: herd.peak_util.workers } : undefined;
  const bossView = () => {
    const b = view.boss!;
    if (b.boss === "split_brain") return <PartitionBattle boss={b as PartitionBoss} hasRegion={(view.architecture.region ?? 0) > 0} onFinish={resolve} busy={busy} />;
    if (b.boss === "big_bottleneck") return <FinalBattle view={view} onView={setView} onFinish={resolve} busy={busy} />;
    return <BossBattle boss={b as BossResult} onFinish={resolve} busy={busy} />;
  };

  return (
    <main className={`bn backdrop-${view.scene.backdrop}`}>
      <header className="bn-head">
        <Link to="/" className="muted">Ops Deck</Link>
        <h1>{view.act.title}</h1>
        <span className="muted">{phase === "ending" ? "Epilogue" : phase === "boss" ? "Boss" : `Decision ${view.step + 1}`}</span>
      </header>

      {phase === "boss" && view.boss ? (
        bossView()
      ) : phase === "ending" ? (
        <Ending view={view} onRestart={restart} onNext={nextAct} busy={busy} />
      ) : (
        <div className="bn-grid">
          <section className="stage" aria-label="Story">
            <h2 className="scene-title">{view.scene.title}</h2>
            {phase === "dialog" && <Dialog key={view.scene.id} lines={view.scene.lines} sceneKey={view.scene.id} onDone={onLinesDone} />}
            <AnimatePresence mode="wait">
              {phase === "dialog" && linesDone && (
                <motion.ul key="choices" className="choices" initial="h" animate="v" exit="h"
                  variants={{ v: { transition: { staggerChildren: 0.09 } }, h: {} }}>
                  {view.scene.choices.map((c) => (
                    <motion.li key={c.id} variants={{ h: { opacity: 0, x: -16 }, v: { opacity: 1, x: 0 } }}>
                      <button className={`choice f-${c.faction}`} onClick={() => choose(c.id)} disabled={busy}>{c.text}</button>
                    </motion.li>
                  ))}
                </motion.ul>
              )}
              {phase === "outcome" && outcome && (
                <motion.div key="outcome" className={`outcome f-${outcome.faction}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  <p>{outcome.outcome}</p>
                  <ul className="effects">
                    {Object.entries(outcome.effects).map(([m, d]) => (
                      <li key={m} className={d! > 0 ? "up" : "down"}>{METRIC_LABEL[m as Metric]} {d! > 0 ? `+${d}` : d}</li>
                    ))}
                    {Object.entries(outcome.added).map(([k, n]) => (
                      <li key={k} className="add">+{n} {view.act.components.find((c) => c.id === k)?.name}</li>
                    ))}
                  </ul>
                  <button className="btn" onClick={proceed} autoFocus>Continue</button>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
          <aside className="side">
            <div className="panel">
              <h3>Beacon's architecture{view.act.order > 1 && ", carried from earlier acts"}</h3>
              <ArchDiagram architecture={view.architecture} components={view.act.components} fresh={fresh} util={util} />
            </div>
            <div className="panel">
              <h3>System health</h3>
              <Metrics metrics={view.metrics} deltas={phase === "outcome" ? outcome?.effects : undefined} />
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
