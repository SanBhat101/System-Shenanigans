import { motion } from "motion/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { gsap, isReduced } from "../../anim/motion";
import type { BossResult } from "../../lib/types";
import type { HerdPulse } from "./HerdScene";

const HerdScene = lazy(() => import("./HerdScene"));
const TIERS: { id: keyof BossResult["waves"][number]["util"]; label: string }[] = [
  { id: "app", label: "App servers" }, { id: "db", label: "Primary DB" }, { id: "replica", label: "Read replicas" }, { id: "workers", label: "Queue workers" },
];
const RESULT_COPY = {
  victory: "Beacon held. Every greeting arrived.",
  pyrrhic: "Beacon bent but didn't break.",
  defeat: "Beacon went dark at midnight.",
};

export function BossBattle({ boss, onFinish, busy }: { boss: BossResult; onFinish: () => void; busy: boolean }) {
  const reduced = isReduced();
  const [wave, setWave] = useState(reduced ? boss.waves.length - 1 : -1);
  const [over, setOver] = useState(reduced);
  const pulse = useRef<HerdPulse>({ rps: 0, served: 1, midnight: false });
  const gauges = useRef<Record<string, HTMLSpanElement | null>>({});
  const flash = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduced) return;
    const tl = gsap.timeline({ delay: 0.6, onComplete: () => setOver(true) });
    boss.waves.forEach((w, i) => {
      tl.call(() => { setWave(i); pulse.current = { rps: w.rps, served: w.served, midnight: w.midnight }; });
      if (w.midnight && flash.current) tl.fromTo(flash.current, { opacity: 0.85 }, { opacity: 0, duration: 1.2, ease: "power2.out" });
      for (const t of TIERS) {
        const el = gauges.current[t.id];
        if (el) tl.to(el, { width: `${Math.min(100, w.util[t.id] * 100)}%`, duration: 0.6, ease: "power2.out" }, "<");
      }
      tl.to({}, { duration: 1.3 });
    });
    tl.call(() => { pulse.current = { rps: 120, served: 1, midnight: false }; });
    return () => { tl.kill(); };
  }, [boss, reduced]);

  const w = boss.waves[Math.max(0, wave)];
  return (
    <section className="boss" aria-label="Boss battle: The Thundering Herd">
      <div className="boss-stage">
        {!reduced && <Suspense fallback={null}><HerdScene pulse={pulse} /></Suspense>}
        <div ref={flash} className="midnight-flash" aria-hidden />
        <div className="boss-hud">
          <span className="wave">Wave {Math.max(1, wave + 1)} of {boss.waves.length}{w?.midnight && ": midnight, and every cache key expires"}</span>
          <span className="rps">{(w?.rps ?? 0).toLocaleString()} <small>req/s</small></span>
          <span className={`served ${w && w.served < 0.82 ? "bad" : w && w.served < 0.97 ? "meh" : ""}`}>{Math.round((w?.served ?? 1) * 100)}% served</span>
        </div>
      </div>
      <div className="gauges">
        {TIERS.map((t) => {
          const u = w?.util[t.id] ?? 0;
          const present = boss.waves.some((x) => x.util[t.id] > 0);
          return (
            <div key={t.id} className={`gauge ${present ? "" : "absent"}`}>
              <span>{t.label}</span>
              <span className="track"><span ref={(el) => { gauges.current[t.id] = el; }} className={u > 1 ? "over" : u > 0.8 ? "warm" : ""} style={reduced ? { width: `${Math.min(100, u * 100)}%` } : undefined} /></span>
              <span className="pct">{present ? `${Math.round(u * 100)}%` : "not built"}</span>
            </div>
          );
        })}
      </div>
      {over && (
        <motion.div className={`boss-result r-${boss.result}`} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <h2>{RESULT_COPY[boss.result]}</h2>
          <p>Average served across the surge: <strong>{Math.round(boss.avg_served * 100)}%</strong>. Your most strained tier was the <strong>{boss.weakest_name}</strong> (peak {Math.round(boss.peak_util[boss.weakest] * 100)}% of capacity).</p>
          <button className="btn" onClick={onFinish} disabled={busy} autoFocus>See what happens next</button>
        </motion.div>
      )}
    </section>
  );
}
