import { animate, stagger } from "animejs";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { gsap, isReduced } from "../../anim/motion";
import { api, ApiError } from "../../lib/api";
import type { Artifact, CaseSummary, CaseView as Case, SolveOut } from "../../lib/types";
import { useUi } from "../../lib/ui";
import { Stars } from "../../ui/Stars";
import "./womm.css";

const KIND_ICON: Record<string, string> = { env: "$", file: "{ }", logs: "≡", network: "⇄", clock: "◷", deps: "⧉", topology: "⌗", build: "⚙" };

function diffLines(a: string, b: string) {
  const al = a.split("\n"), bl = b.split("\n");
  const n = Math.max(al.length, bl.length);
  return Array.from({ length: n }, (_, i) => ({ l: al[i] ?? "", p: bl[i] ?? "", diff: (al[i] ?? "") !== (bl[i] ?? "") }));
}

function Evidence({ a, onInspect, busy, solved }: { a: Artifact; onInspect: () => void; busy: boolean; solved: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!a.revealed || !ref.current || isReduced()) return;
    const rows = ref.current.querySelectorAll(".diff-row.diff");
    animate(ref.current.querySelectorAll(".diff-row"), { opacity: [0, 1], translateY: [6, 0], delay: stagger(40), duration: 300, ease: "outQuad" });
    if (rows.length) animate(rows, { backgroundColor: ["rgba(255,216,77,0.9)", "rgba(255,216,77,0.28)"], delay: stagger(90, { start: 250 }), duration: 900, ease: "outExpo" });
    const note = ref.current.querySelector(".clue");
    if (note) animate(note, { scale: [1.4, 1], rotate: [-8, -1.5], opacity: [0, 1], duration: 500, delay: 350, ease: "outBack(2)" });
  }, [a.revealed]);

  if (!a.revealed)
    return (
      <button className="evidence sealed" onClick={onInspect} disabled={busy || solved}>
        <span className="ev-icon" aria-hidden>{KIND_ICON[a.kind] ?? "?"}</span>
        <span className="ev-name">{a.name}</span>
        <span className="ev-cta">Inspect</span>
      </button>
    );
  const rows = diffLines(a.local ?? "", a.prod ?? "");
  return (
    <div className="evidence open" ref={ref}>
      <span className="ev-name"><span aria-hidden>{KIND_ICON[a.kind]}</span> {a.name}</span>
      <div className="diff" role="table" aria-label={`${a.name}: laptop vs production`}>
        <div className="diff-row head" role="row"><span role="columnheader">Laptop</span><span role="columnheader">Production</span></div>
        {rows.map((r, i) => (
          <div key={i} role="row" className={`diff-row ${r.diff ? "diff" : ""}`}><code role="cell">{r.l || " "}</code><code role="cell">{r.p || " "}</code></div>
        ))}
      </div>
      <p className={`clue ${a.clue ? "" : "herring"}`}>{a.clue ?? "Nothing unusual here."}</p>
    </div>
  );
}

export default function CaseView() {
  const { caseId } = useParams();
  const nav = useNavigate();
  const [c, setC] = useState<Case | null>(null);
  const [cause, setCause] = useState("");
  const [fix, setFix] = useState("");
  const [busy, setBusy] = useState(false);
  const [verdict, setVerdict] = useState<SolveOut | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const prodRef = useRef<HTMLDivElement>(null);
  const stampRef = useRef<HTMLDivElement>(null);
  const { unlocked, say } = useUi();

  useEffect(() => {
    setC(null); setVerdict(null); setCause(""); setFix(""); setError(null);
    api<Case>(`/api/puzzles/${caseId}`).then(setC).catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't open this case."));
    api<CaseSummary[]>("/api/puzzles").then((all) => {
      const i = all.findIndex((x) => x.id === caseId);
      setNext(all[i + 1]?.id ?? null);
    });
  }, [caseId]);

  async function inspect(id: string) {
    if (!c) return;
    setBusy(true);
    try {
      const r = await api<Artifact & { artifact: string }>(`/api/puzzles/${c.id}/inspect`, { method: "POST", json: { artifact: id } });
      setC({ ...c, artifacts: c.artifacts.map((a) => (a.id === id ? { ...a, ...r } : a)) });
    } finally { setBusy(false); }
  }

  async function solve(e: FormEvent) {
    e.preventDefault();
    if (!c || !cause || !fix) return;
    setBusy(true);
    try {
      const r = await api<SolveOut>(`/api/puzzles/${c.id}/solve`, { method: "POST", json: { cause, fix } });
      setVerdict(r);
      if (r.solved) {
        unlocked(r.new_concepts);
        if (!isReduced() && prodRef.current) {
          const tl = gsap.timeline({ onComplete: () => setC(r.case) });
          tl.to(prodRef.current.querySelector(".deploy-bar span"), { width: "100%", duration: 1.1, ease: "power2.inOut" })
            .to(prodRef.current, { "--fire": 0, duration: 0.5 })
            .fromTo(prodRef.current, { rotateY: 0 }, { rotateY: 360, duration: 0.8, ease: "power3.out" }, "<");
        } else setC(r.case);
      } else {
        setC(r.case);
        if (!isReduced() && prodRef.current) gsap.fromTo(prodRef.current, { x: -10 }, { x: 0, duration: 0.5, ease: "elastic.out(1.2, 0.25)" });
      }
    } catch (err) {
      say(err instanceof ApiError ? err.message : "The deploy didn't go through. Try again.");
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (c?.solved && stampRef.current && !isReduced())
      animate(stampRef.current, { scale: [3, 1], rotate: [-30, -12], opacity: [0, 1], duration: 650, ease: "outBack(1.6)" });
  }, [c?.solved]);

  async function replay() {
    if (!c) return;
    const fresh = await api<Case>(`/api/puzzles/${c.id}/replay`, { method: "POST" });
    setC(fresh); setVerdict(null); setCause(""); setFix("");
  }

  if (error) return <main className="womm"><p className="error-box" role="alert">{error} <Link to="/womm">Back to the case files</Link></p></main>;
  if (!c) return <main className="womm"><p>Pulling the case file…</p></main>;
  const inspected = c.artifacts.filter((a) => a.revealed).length;

  return (
    <main className="womm">
      <nav className="womm-crumbs"><Link to="/womm">Case files</Link> <span aria-hidden>/</span> Case {c.order}</nav>
      <header className="case-head">
        <h1>{c.title}</h1>
        <p className="case-tagline">“{c.tagline}”</p>
      </header>

      <section className="ticket">
        <span className="reporter">{c.reporter}</span>
        <p>{c.ticket}</p>
      </section>

      <section className="machines">
        <div className="machine local">
          <h2>Laptop</h2>
          <p className="mood">Works</p>
          <code>{c.symptom_local}</code>
        </div>
        <div ref={prodRef} className={`machine prod ${c.solved ? "fixed" : ""}`} style={{ ["--fire" as string]: c.solved ? 0 : 1 }}>
          <h2>Production</h2>
          <p className="mood">{c.solved ? "Works now" : "On fire"}</p>
          <code>{c.solved ? c.symptom_local.replace(/^.*?→/, "→") : c.symptom_prod}</code>
          <div className="deploy-bar" aria-hidden><span /></div>
        </div>
      </section>

      <section className="evidence-board" aria-labelledby="ev-h">
        <div className="board-head">
          <h2 id="ev-h">Evidence</h2>
          <span>{inspected} inspected, par {c.par_inspections}</span>
        </div>
        <div className="evidence-grid">
          {c.artifacts.map((a) => <Evidence key={a.id} a={a} onInspect={() => inspect(a.id)} busy={busy} solved={c.solved} />)}
        </div>
      </section>

      {!c.solved ? (
        <form className="diagnosis" onSubmit={solve}>
          <fieldset>
            <legend>What's actually wrong?</legend>
            {c.causes.map((o) => (
              <label key={o.id} className={`opt ${verdict && !verdict.solved && cause === o.id ? (verdict.cause_ok ? "ok" : "bad") : ""}`}>
                <input type="radio" name="cause" value={o.id} checked={cause === o.id} onChange={() => setCause(o.id)} /> {o.text}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>How do you fix it properly?</legend>
            {c.fixes.map((o) => (
              <label key={o.id} className={`opt ${verdict && !verdict.solved && fix === o.id ? (verdict.fix_ok ? "ok" : "bad") : ""}`}>
                <input type="radio" name="fix" value={o.id} checked={fix === o.id} onChange={() => setFix(o.id)} /> {o.text}
              </label>
            ))}
          </fieldset>
          <AnimatePresence>
            {verdict && !verdict.solved && (
              <motion.p className="quip" role="alert" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}>
                Still broken. {verdict.quip}
              </motion.p>
            )}
          </AnimatePresence>
          <button className="btn deploy" disabled={busy || !cause || !fix}>{busy ? "Deploying…" : "Deploy the fix"}</button>
          {c.attempts > 0 && <p className="attempts">Attempts: {c.attempts}</p>}
        </form>
      ) : (
        <section className="closed-panel">
          <div ref={stampRef} className="big-stamp" aria-hidden>Case closed</div>
          <Stars n={c.stars} />
          <p className="why">{c.explanation}</p>
          <p className="answer"><strong>Cause:</strong> {c.causes.find((o) => o.id === c.solution?.cause)?.text}<br /><strong>Fix:</strong> {c.fixes.find((o) => o.id === c.solution?.fix)?.text}</p>
          <div className="closed-actions">
            {next ? <button className="btn" onClick={() => nav(`/womm/${next}`)}>Open the next case</button> : <Link className="btn" to="/womm">All cases closed. Back to the files</Link>}
            {c.stars < 3 && <button className="btn btn-ghost" onClick={replay}>Replay for 3 stars</button>}
          </div>
        </section>
      )}
    </main>
  );
}
