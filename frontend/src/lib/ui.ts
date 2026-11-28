import { create } from "zustand";

interface UiState {
  toast: string | null;
  concepts: string[];
  say: (m: string) => void;
  clearToast: () => void;
  unlocked: (ids: string[]) => void;
  shiftConcept: () => void;
}

/** App-wide toasts and the "new codex entry" queue. */
export const useUi = create<UiState>((set) => ({
  toast: null,
  concepts: [],
  say: (toast) => set({ toast }),
  clearToast: () => set({ toast: null }),
  unlocked: (ids) => ids.length && set((s) => ({ concepts: [...s.concepts, ...ids] })),
  shiftConcept: () => set((s) => ({ concepts: s.concepts.slice(1) })),
}));
