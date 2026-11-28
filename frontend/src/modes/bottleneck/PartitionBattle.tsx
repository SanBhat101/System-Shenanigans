import { animate, svg } from "animejs";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { gsap, isReduced } from "../../anim/motion";
import type { PartitionBoss } from "../../lib/types";

const RESULT_COPY = {
  victory: "Both sides of the Divide kept one truth.",
  pyrrhic: "Beacon stayed up, but the two sides disagreed.",
  defeat: "The split won. Beacon now has two histories.",
};
const PHASE_NOTE: Record<string, string> = {
  calm: "Normal traffic. Writes cross the Divide to wherever they're accepted.",
  hotspot: "Two billion fans want one key. Whatever holds it takes the heat.",
  cut: "The link is down. Each side decides alone what to accept.",
  cut_long: "Hours pass. Every write accepted on both sides is a future conflict.",
  heal: "The link is back. Can the two sides agree on what happened?",
  aftershock: "Clients retry everything that failed, and Customs is still slow.",
};
const LINK = "M 255 160 C 380 90, 520 90, 650 160";

/** Act II boss: a six-phase partition drill between Kel and Tessaly. */
export function PartitionBattle({ boss, hasRegion, onFinish, busy }: { boss: PartitionBoss; hasRegion: boolean; onFinish: () => void; busy: boolean }) {
  const reduced = isReduced();
  const [phase, setPhase] = useState(reduced ? boss.phases.length - 1 : -1);
  const [over, setOver] = useState(reduced);
  const root = useRef<SVGSVGElement>(null);
  const link = useRef<SVGPathElement>(null);
  const dots = useRef<(SVGCircleElement | null)[]>([]);
  const served = useRef<HTMLSpanElement>(null);
  const integrity = useRef<HTMLSpanElement>(null);

  // packets riding the link, both directions
  useEffect(() => {
    if (reduced || !link.current) return;
    const anims = dots.current.filter(Boolean).map((d, i) =>
      animate(d!, { ...svg.createMotionPath(link.current!), duration: 1800, loop: true, ease: "linear", delay: i * 300, reversed: i % 2 === 1 }));
    return () => anims.forEach((a) => a.revert());
  }, [reduced]);

  useEffect(() => {
    if (reduced || !root.current) return;
    const q = gsap.utils.selector(root.current);
    const tl = gsap.timeline({ delay: 0.5, onComplete: () => setOver(true) });
    boss.phases.forEach((p, i) => {
      tl.call(() => setPhase(i));
      if (p.id === "cut") {
        tl.to(q(".link-main"), { strokeDashoffset: 100, opacity: 0.15, duration: 0.5, ease: "power3.in" }, "<")
          .to(q(".packet"), { opacity: 0, duration: 0.2 }, "<")
          .fromTo(q(".spark"), { opacity: 1, scale: 0.2, transformOrigin: "50% 50%" }, { opacity: 0, scale: 2.4, duration: 0.8, ease: "expo.out" }, "<0.3")
          .to(q(".planet"), { x: (k: number) => (k === 0 ? -14 : 14), duration: 0.6, ease: "power2.out" }, "<");
      }
      if (p.id === "heal") {
        tl.to(q(".link-main"), { strokeDashoffset: 0, opacity: 1, duration: 0.8, ease: "power2.out" }, "<")
          .to(q(".packet"), { opacity: 1, duration: 0.3 }, "<0.5")
          .to(q(".planet"), { x: 0, duration: 0.8, ease: "elastic.out(1, 0.6)" }, "<");
      }
      tl.to(q(".crown"), { opacity: p.integrity < 0.85 ? 1 : 0, y: p.integrity < 0.85 ? 0 : 8, duration: 0.4 }, "<");
      if (served.current) tl.to(served.current, { width: `${p.served * 100}%`, duration: 0.6, ease: "power2.out" }, "<");
      if (integrity.current) tl.to(integrity.current, { width: `${p.integrity * 100}%`, duration: 0.6, ease: "power2.out" }, "<");
      tl.to({}, { duration: 1.9 });
    });
    return () => { tl.kill(); };
  }, [boss, reduced]);

  const p = boss.phases[Math.max(0, phase)];
  const cut = p && (p.id === "cut" || p.id === "cut_long");
  return (
    <section className="boss" aria-label="Boss battle: Split-Brain">
      <div className="boss-stage partition-stage">
        <svg ref={root} viewBox="0 0 900 360" className="partition-svg" aria-hidden>
          <defs>
            <radialGradient id="kel" cx="40%" cy="35%"><stop offset="0%" stopColor="#ffd58f" /><stop offset="70%" stopColor="#ffb547" /><stop offset="100%" stopColor="#7a4a12" /></radialGradient>
            <radialGradient id="tess" cx="40%" cy="35%"><stop offset="0%" stopColor="#b9fff1" /><stop offset="70%" stopColor="#3fe0c5" /><stop offset="100%" stopColor="#0f5a50" /></radialGradient>
          </defs>
          <path ref={link} d={LINK} fill="none" stroke="none" />
          <path className="link-main" d={LINK} fill="none" stroke="#f2eeff" strokeWidth="3" pathLength={100} strokeDasharray="100" strokeDashoffset="0" strokeLinecap="round" opacity={reduced && cut ? 0.15 : 1} />
          {[0, 1, 2, 3].map((i) => <circle key={i} ref={(el) => { dots.current[i] = el; }} className="packet" r="5" fill={i % 2 ? "#3fe0c5" : "#ffb547"} />)}
          <g className="spark" opacity="0"><circle cx="452" cy="108" r="26" fill="none" stroke="#ff4f9a" strokeWidth="4" /></g>
          <g className="planet">
            <circle cx="170" cy="170" r="84" fill="url(#kel)" />
            <text x="170" y="282" textAnchor="middle" className="planet-name">Kel (primary)</text>
            <text className="crown" x="170" y="62" textAnchor="middle" opacity="0">♛ Primus</text>
          </g>
          <g className="planet">
            <circle cx="730" cy="170" r="72" fill={hasRegion ? "url(#tess)" : "none"} stroke={hasRegion ? "none" : "#3fe0c5"} strokeWidth="3" strokeDasharray={hasRegion ? undefined : "8 8"} />
            <text x="730" y="282" textAnchor="middle" className="planet-name">{hasRegion ? "Tessaly region" : "Tessaly (no region)"}</text>
            <text className="crown" x="730" y="72" textAnchor="middle" opacity="0">♛ Secundus</text>
          </g>
        </svg>
        <div className="boss-hud">
          <span className="wave">Phase {Math.max(1, phase + 1)} of {boss.phases.length}: {p?.label}</span>
          <span className="phase-note">{p ? PHASE_NOTE[p.id] : ""}</span>
        </div>
      </div>
      <ol className="phase-chips" aria-label="Phases">
        {boss.phases.map((x, i) => {
          const score = x.served * 0.6 + x.integrity * 0.4;
          return <li key={x.id} className={`${i <= phase ? "done" : ""} ${score < 0.8 ? "bad" : score < 0.93 ? "meh" : "good"}`}>{x.label}</li>;
        })}
      </ol>
      <div className="gauges two">
        <div className="gauge"><span>Requests served</span><span className="track"><span ref={served} style={reduced ? { width: `${p.served * 100}%` } : undefined} /></span><span className="pct">{p ? `${Math.round(p.served * 100)}%` : ""}</span></div>
        <div className="gauge"><span>Data integrity (one truth)</span><span className="track"><span ref={integrity} className="integrity" style={reduced ? { width: `${p.integrity * 100}%` } : undefined} /></span><span className="pct">{p ? `${Math.round(p.integrity * 100)}%` : ""}</span></div>
      </div>
      {over && (
        <motion.div className={`boss-result r-${boss.result}`} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <h2>{RESULT_COPY[boss.result]}</h2>
          <p>Served <strong>{Math.round(boss.avg_served * 100)}%</strong> of requests, with <strong>{Math.round(boss.avg_integrity * 100)}%</strong> data integrity across the drill. The worst moment came from your <strong>{boss.weakest_name}</strong>.</p>
          <button className="btn" onClick={onFinish} disabled={busy} autoFocus>See what happens next</button>
        </motion.div>
      )}
    </section>
  );
}
