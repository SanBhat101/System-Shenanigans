import { useEffect, useRef, useState } from "react";
import { gsap, isReduced } from "../../anim/motion";
import type { Line } from "../../lib/types";

export const SPEAKERS: Record<string, { color: string; side: "order" | "syndicate" | "neutral"; glyph: string }> = {
  "Vera Quorum": { color: "var(--order)", side: "order", glyph: "VQ" },
  "Rhea Failover": { color: "var(--health)", side: "order", glyph: "RF" },
  Otto: { color: "#9b8cff", side: "neutral", glyph: "◉‿◉" },
  "Lord N+1": { color: "var(--syndicate)", side: "syndicate", glyph: "N+1" },
  "The Herd": { color: "var(--syndicate)", side: "syndicate", glyph: "≋≋" },
  "???": { color: "var(--syndicate)", side: "syndicate", glyph: "▮" },
  "Sela Shard": { color: "#7fd1ff", side: "order", glyph: "SS" },
  "Dex Tracer": { color: "#c6ff7a", side: "order", glyph: "DT" },
  "Councillor Ammet": { color: "#e6d7a8", side: "neutral", glyph: "CA" },
  "Lady Hotspot": { color: "#ff7a45", side: "syndicate", glyph: "🔥" },
  Primus: { color: "var(--syndicate)", side: "syndicate", glyph: "I" },
  Secundus: { color: "#c94dff", side: "syndicate", glyph: "II" },
  "Memory Leech": { color: "#b6ff4f", side: "syndicate", glyph: "p99" },
  Narrator: { color: "var(--dim)", side: "neutral", glyph: "" },
};

/** Lines appear one at a time; each types itself in. Click, Enter or Space to hurry along. */
export function Dialog({ lines, onDone, sceneKey }: { lines: Line[]; onDone: () => void; sceneKey: string }) {
  const [shown, setShown] = useState(1);
  const textRef = useRef<HTMLParagraphElement>(null);
  const tween = useRef<gsap.core.Tween | null>(null);
  const done = shown >= lines.length;

  useEffect(() => setShown(1), [sceneKey]);
  useEffect(() => { if (done) onDone(); }, [done, onDone]);

  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    const full = lines[shown - 1]?.text ?? "";
    if (isReduced()) { el.textContent = full; return; }
    const o = { n: 0 };
    tween.current = gsap.to(o, { n: full.length, duration: Math.min(2.4, full.length / 55), ease: "none", onUpdate: () => { el.textContent = full.slice(0, Math.round(o.n)); } });
    return () => { tween.current?.kill(); };
  }, [shown, lines]);

  const advance = () => {
    if (tween.current?.isActive()) { tween.current.progress(1); return; }
    setShown((n) => Math.min(lines.length, n + 1));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Enter" || e.key === " ") && (e.target as HTMLElement).tagName !== "BUTTON") { e.preventDefault(); advance(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  return (
    <div className="dialog" onClick={advance}>
      {lines.slice(0, shown).map((ln, i) => {
        const sp = SPEAKERS[ln.speaker] ?? SPEAKERS.Narrator;
        const isLast = i === shown - 1;
        return (
          <div key={i} className={`line side-${sp.side} ${ln.speaker === "Narrator" ? "narr" : ""} ${isLast ? "current" : "past"}`} style={{ ["--c" as string]: sp.color }}>
            {sp.glyph && <span className="portrait" aria-hidden>{sp.glyph}</span>}
            <div>
              {ln.speaker !== "Narrator" && <span className="speaker">{ln.speaker}</span>}
              <p ref={isLast ? textRef : undefined} aria-live={isLast ? "polite" : undefined}>{isLast ? "" : ln.text}</p>
            </div>
          </div>
        );
      })}
      {!done && <button className="btn btn-sm btn-quiet dialog-next" onClick={(e) => { e.stopPropagation(); advance(); }}>Next line</button>}
    </div>
  );
}
