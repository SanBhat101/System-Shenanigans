import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { gsap, isReduced } from "../../anim/motion";
import type { StoryView } from "../../lib/types";
import { Dialog } from "./Dialog";

const ROMAN = ["", "I", "II", "III", "IV", "V"];

export function Ending({ view, onRestart, onNext, busy }: {
  view: StoryView; onRestart: (act?: string) => void; onNext: () => void; busy: boolean;
}) {
  const [linesDone, setLinesDone] = useState(false);
  const cliff = useRef<HTMLDivElement>(null);
  const finale = !view.act.next;
  useEffect(() => {
    if (!linesDone || !cliff.current || isReduced()) return;
    const tl = gsap.timeline();
    tl.from(cliff.current, { opacity: 0, duration: 0.01 })
      .from(cliff.current.querySelectorAll("p"), { opacity: 0, y: 14, filter: "blur(6px)", stagger: 1.1, duration: 1.1, ease: "power2.out" })
      .fromTo(cliff.current.querySelector(".bb-title"), { opacity: 0, letterSpacing: "0.6em" }, { opacity: 1, letterSpacing: "0.02em", duration: 1.6, ease: "expo.out" });
    if (finale) tl.fromTo(cliff.current.querySelector(".bb-sub"), { opacity: 0 }, { opacity: 1, duration: 1.2 }, "-=0.4");
    return () => { tl.revert(); };
  }, [linesDone, finale]);

  const board = view.act.id === "act1" ? "" : `&board=health_${view.act.id}`;
  return (
    <section className={`ending r-${view.scene.result}`}>
      <h2>{view.scene.title}</h2>
      <Dialog lines={view.scene.lines} sceneKey={view.scene.id} onDone={() => setLinesDone(true)} />
      {linesDone && (
        <>
          <div className="cliff" ref={cliff}>
            {view.scene.cliffhanger.map((ln, i) => (
              <p key={i} className={ln.speaker === "???" ? "voice" : ""}>{ln.text}</p>
            ))}
            <div className="bb-title" aria-hidden>THE BIG BOTTLENECK</div>
            {finale && <div className="bb-sub">There is always a narrowest point.</div>}
          </div>
          <div className="ending-score">
            <div><span className="muted">Architecture Health, {view.act.title.split(":")[0]}</span><strong>{view.health?.toLocaleString()}</strong></div>
            <div className="ending-actions">
              {view.act.next && <button className="btn" onClick={onNext} disabled={busy} autoFocus>Continue to {view.act.next.title}</button>}
              <button className={`btn ${view.act.next ? "btn-ghost" : ""}`} onClick={() => onRestart(view.act.id)} disabled={busy}>Replay {view.act.title.split(":")[0]}</button>
              <Link className="btn btn-ghost" to={`/leaderboards?mode=bottleneck${board}`}>See the leaderboard</Link>
            </div>
          </div>
          {view.acts.filter((a) => a.reached && a.id !== view.act.id).length > 0 && (
            <nav className="act-jump" aria-label="Replay another act">
              <span className="muted">Replay from an earlier act:</span>
              {view.acts.filter((a) => a.reached && a.id !== view.act.id).map((a) => (
                <button key={a.id} className="btn btn-sm btn-ghost" disabled={busy} onClick={() => onRestart(a.id)}>Act {ROMAN[a.order]}</button>
              ))}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
