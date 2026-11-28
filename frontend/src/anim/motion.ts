import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { create } from "zustand";
import { persist } from "zustand/middleware";

gsap.registerPlugin(useGSAP, MotionPathPlugin);

const systemReduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

interface MotionPref {
  /** null = follow the OS setting */
  override: boolean | null;
  setOverride: (v: boolean | null) => void;
}

export const useMotionPref = create<MotionPref>()(
  persist((set) => ({ override: null, setOverride: (override) => set({ override }) }), { name: "shenanigans-motion" }),
);

export const isReduced = () => useMotionPref.getState().override ?? systemReduced();
export const useReducedMotion = () => useMotionPref((s) => s.override) ?? systemReduced();

export { gsap, useGSAP };
