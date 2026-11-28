import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import "./ui.css";

export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 4500);
    return () => clearTimeout(t);
  }, [message, onDone]);
  return (
    <AnimatePresence>
      {message && (
        <motion.div className="toast" role="status" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }}>
          {message}
          <button onClick={onDone} aria-label="Dismiss">×</button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
