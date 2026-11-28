import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../lib/api";
import type { CaseSummary } from "../../lib/types";
import { Stars } from "../../ui/Stars";
import "./womm.css";

export default function CaseList() {
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  useEffect(() => { api<CaseSummary[]>("/api/puzzles").then(setCases); }, []);
  const stars = cases?.reduce((a, c) => a + c.best_stars, 0) ?? 0;
  return (
    <main className="womm">
      <header className="womm-head">
        <h1>Works On My Machine</h1>
        <p>Every ticket swears the code is fine, and every ticket is right. Compare the laptop with production, find what's different, and fix that instead.</p>
        {cases && (
          <p className="womm-tally">
            <span className="tally-track" role="progressbar" aria-valuemin={0} aria-valuemax={cases.length * 3} aria-valuenow={stars} aria-label="Stars earned">
              <span style={{ width: `${(stars / (cases.length * 3)) * 100}%` }} />
            </span>
            <span>★ {stars} of {cases.length * 3} stars, {cases.filter((c) => c.best_stars > 0).length} of {cases.length} cases closed</span>
          </p>
        )}
      </header>
      <ol className="case-grid">
        {cases?.map((c) => (
          <li key={c.id}>
            {c.unlocked ? (
              <Link to={`/womm/${c.id}`} className={`case-card ${c.best_stars ? "closed" : ""}`}>
                <span className="case-no">Case {c.order}</span>
                <strong>{c.title}</strong>
                <span className="case-tag">“{c.tagline}”</span>
                {c.best_stars > 0 ? <Stars n={c.best_stars} /> : <span className="case-open">Open case</span>}
                {c.best_stars > 0 && <span className="stamp" aria-hidden>Closed</span>}
              </Link>
            ) : (
              <div className="case-card locked" aria-disabled>
                <span className="case-no">Case {c.order}</span>
                <strong>{c.title}</strong>
                <span className="case-tag">Close case {c.order - 1} to open this file.</span>
              </div>
            )}
          </li>
        ))}
      </ol>
    </main>
  );
}
