import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Render quality tiers.
 * 0 = low: no post-processing, no shadows, 1x pixels, fewer particles.
 * 1 = medium: bloom at reduced cost, soft shadows, up to 1.5x pixels.
 * 2 = high: full bloom with MSAA, high-res shadows, up to 2x pixels.
 */
export type Tier = 0 | 1 | 2;
export type GfxSetting = "auto" | "low" | "medium" | "high";

interface Probe {
  webgl: boolean; tier: Tier; renderer: string;
  /** Largest framebuffer edge this context will allocate (texture, renderbuffer and viewport limits). */
  maxEdge: number;
  /** MSAA samples available to render targets; 0 on WebGL1. */
  maxSamples: number;
  /** The browser hides the GPU (resistFingerprinting and similar); its DPR may be spoofed too. */
  masked: boolean;
}

let probed: Probe | null = null;

/** One-off look at the device. Never throws; unknown devices land on medium. */
export function probe(): Probe {
  if (probed) return probed;
  if (typeof document === "undefined") return (probed = { webgl: false, tier: 0, renderer: "", maxEdge: 2048, maxSamples: 0, masked: false });
  let renderer = "";
  let webgl = false;
  let maxEdge = 4096;
  let maxSamples = 0;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
    if (gl) {
      webgl = true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "").toLowerCase();
      const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | null;
      maxEdge = Math.min(
        gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048,
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 2048,
        vp ? Math.min(vp[0], vp[1]) : 2048,
      );
      if ("MAX_SAMPLES" in gl) maxSamples = (gl as WebGL2RenderingContext).getParameter((gl as WebGL2RenderingContext).MAX_SAMPLES) || 0;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch { /* stays false */ }

  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const cores = nav.hardwareConcurrency ?? 4;
  const mem = nav.deviceMemory ?? 8; // Safari and Firefox don't report it
  const coarse = matchMedia("(pointer: coarse)").matches;
  const apple = /apple/.test(renderer) || /iphone|ipad|macintosh/i.test(navigator.userAgent);

  // Firefox with resistFingerprinting reports "Mozilla" and runs WebGL in min-capability mode.
  const masked = webgl && (renderer === "mozilla" || renderer === "webkit webgl" || renderer === "");

  let tier: Tier;
  if (!webgl || /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/.test(renderer)) tier = 0;
  else if (nav.connection?.saveData || cores <= 2 || mem <= 2) tier = 0;
  else if (coarse) tier = apple || (cores >= 8 && mem >= 6) ? 1 : mem <= 3 ? 0 : 1;
  else if (masked) tier = 1; // can't tell what's underneath; medium is safe almost everywhere
  else if (/intel/.test(renderer) && !/arc/.test(renderer)) tier = 1; // integrated laptop graphics
  else if (/mali-g[57]|adreno \(tm\) [56]/.test(renderer)) tier = 1; // ARM Chromebooks
  else tier = 2;
  return (probed = { webgl, tier, renderer, maxEdge, maxSamples, masked });
}

interface GfxState {
  setting: GfxSetting;
  /** Runtime steps down from the ceiling when frames drop; resets on navigation. */
  penalty: number;
  setSetting: (s: GfxSetting) => void;
  decline: () => void;
  incline: () => void;
}

export const useGfx = create<GfxState>()(
  persist(
    (set) => ({
      setting: "auto",
      penalty: 0,
      setSetting: (setting) => set({ setting, penalty: 0 }),
      decline: () => set((s) => ({ penalty: Math.min(2, s.penalty + 1) })),
      incline: () => set((s) => ({ penalty: Math.max(0, s.penalty - 1) })),
    }),
    { name: "shenanigans-gfx", partialize: (s) => ({ setting: s.setting }) },
  ),
);

const FIXED: Record<Exclude<GfxSetting, "auto">, Tier> = { low: 0, medium: 1, high: 2 };

/** The ceiling the player chose (or the device allows), before runtime adjustments. */
export const ceilingTier = (setting: GfxSetting): Tier => (setting === "auto" ? probe().tier : FIXED[setting]);

export function useTier(): Tier {
  const setting = useGfx((s) => s.setting);
  const penalty = useGfx((s) => s.penalty);
  const ceiling = ceilingTier(setting);
  // A fixed choice is respected; only "auto" adapts at runtime.
  return (setting === "auto" ? Math.max(0, ceiling - penalty) : ceiling) as Tier;
}

/** Scale a particle budget by tier. */
export const budget = (tier: Tier, high: number) => Math.round(high * [0.35, 0.7, 1][tier]);

/** Highest pixel density per tier. Low still goes a little above 1 so scaled laptop screens stay crisp. */
export const DPR_CAP: Record<Tier, number> = { 0: 1.25, 1: 1.5, 2: 2 };
/**
 * Pixels shaded per frame, per tier. Fill rate is what kills phones and integrated GPUs, so the
 * density is lowered until the canvas fits this budget, whatever the screen size.
 */
export const PIXEL_BUDGET: Record<Tier, number> = { 0: 1.4e6, 1: 2.4e6, 2: 4.2e6 };
/** MSAA samples for the post-processing target. Medium gets 2 so edges stay smooth with bloom on. */
export const MSAA: Record<Tier, number> = { 0: 0, 1: 2, 2: 4 };
