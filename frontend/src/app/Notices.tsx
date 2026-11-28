import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { Concept } from "../lib/types";
import { Link } from "react-router";
import { useUi } from "../lib/ui";
import { Toast } from "../ui/Toast";
import "./shell.css";

/** Global toast + "codex entry unlocked" cards, one at a time. */
export function Notices() {
  const { toast, clearToast, concepts, shiftConcept } = useUi();
  const current = concepts[0];
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (current && !names[current])
      api<{ concepts: Concept[] }>("/api/codex").then((r) => setNames(Object.fromEntries(r.concepts.map((c) => [c.id, c.name])))).catch(() => {});
  }, [current, names]);
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(shiftConcept, 2600);
    return () => clearTimeout(t);
  }, [current, shiftConcept]);
  return (
    <>
      <Toast message={toast} onDone={clearToast} />
      <AnimatePresence>
        {current && (
          <motion.div key={current} className="concept-card" role="status"
            initial={{ x: 60, opacity: 0, rotate: 4 }} animate={{ x: 0, opacity: 1, rotate: 0 }} exit={{ x: 60, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 24 }}>
            <span className="muted">Codex entry unlocked</span>
            <strong>{names[current] ?? current.replace(/_/g, " ")}</strong>
            <Link to="/codex">Read it in the Codex</Link>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
