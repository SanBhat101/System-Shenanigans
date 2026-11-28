import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./ui.css";

export function Sheet({ open, onClose, title, children, color }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; color?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input,button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [open, onClose]);

  // Portalled to <body>: an ancestor with backdrop-filter/transform (the top bar has one)
  // would otherwise become the containing block and trap this fixed overlay inside it.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div ref={ref} className="sheet" role="dialog" aria-modal aria-label={title}
            style={{ ["--c" as string]: color }}
            initial={{ y: 40, opacity: 0, rotateX: -12 }} animate={{ y: 0, opacity: 1, rotateX: 0 }} exit={{ y: 20, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}>
            <h2>{title}</h2>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
