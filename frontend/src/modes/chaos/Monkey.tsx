import { animate } from "animejs";
import { useEffect, useRef } from "react";
import { isReduced } from "../../anim/motion";

/** The company mascot. Shakes when it's ready to cause trouble, slumps while it's recovering. */
export function Monkey({ ready, rampage }: { ready: boolean; rampage: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current || isReduced() || !ready) return;
    const a = animate(ref.current.querySelector(".arm")!, { rotate: [-18, 22], duration: 380, alternate: true, loop: true, ease: "inOutSine" });
    return () => { a.revert(); };
  }, [ready]);
  useEffect(() => {
    if (!rampage || !ref.current || isReduced()) return;
    animate(ref.current, { rotate: [0, -14, 12, -8, 0], scale: [1, 1.25, 1], duration: 700, ease: "outElastic(1, .5)" });
  }, [rampage]);
  return (
    <svg ref={ref} viewBox="0 0 64 64" width="56" height="56" aria-hidden className={ready ? "" : "tired"}>
      <circle cx="32" cy="34" r="18" fill="#8a5a3c" />
      <circle cx="14" cy="30" r="7" fill="#8a5a3c" /><circle cx="50" cy="30" r="7" fill="#8a5a3c" />
      <ellipse cx="32" cy="39" rx="11" ry="9" fill="#e7c39a" />
      <circle cx="26" cy="31" r="3" fill="#1a1530" /><circle cx="38" cy="31" r="3" fill="#1a1530" />
      <path d={ready ? "M26 42 q6 5 12 0" : "M26 44 q6 -4 12 0"} stroke="#1a1530" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <g className="arm" style={{ transformOrigin: "50px 40px" }}>
        <path d="M50 40 L60 22" stroke="#8a5a3c" strokeWidth="5" strokeLinecap="round" />
        <path d="M57 18 l8 -2 l-3 7 z" fill="#ffb547" />
      </g>
    </svg>
  );
}
