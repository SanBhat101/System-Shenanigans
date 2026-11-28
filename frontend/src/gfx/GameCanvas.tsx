import { Canvas, useThree, type CanvasProps } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { DPR_CAP, MSAA, PIXEL_BUDGET, probe, useGfx, useTier, type Tier } from "./quality";
import "./gfx.css";

/** With the composer on, tone mapping happens there, once, after bloom. */
function ToneSync({ post }: { post: boolean }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => { gl.toneMapping = post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; }, [gl, post]);
  return null;
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn("3D scene disabled:", e); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** Pause rendering when the canvas is scrolled away or the tab is hidden; also report its CSS size. */
function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(true);
  const [size, setSize] = useState<[number, number]>(() =>
    typeof window === "undefined" ? [1280, 720] : [window.innerWidth, window.innerHeight]);
  const [visible, setVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  useEffect(() => {
    const el = ref.current;
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    let io: IntersectionObserver | undefined;
    if (el && "IntersectionObserver" in window) {
      io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: "120px" });
      io.observe(el);
    }
    let ro: ResizeObserver | undefined;
    if (el && "ResizeObserver" in window) {
      // Round to 64px steps so a scrollbar or URL bar showing up doesn't reallocate buffers.
      ro = new ResizeObserver(([e]) => {
        const w = Math.ceil(e.contentRect.width / 64) * 64, h = Math.ceil(e.contentRect.height / 64) * 64;
        setSize((p) => (p[0] === w && p[1] === h ? p : [w, h]));
      });
      ro.observe(el);
    }
    return () => { document.removeEventListener("visibilitychange", onVis); io?.disconnect(); ro?.disconnect(); };
  }, []);
  return [ref, inView && visible, size] as const;
}

export interface Glow { intensity?: number; threshold?: number; radius?: number }

function Post({ tier, glow }: { tier: Tier; glow: Glow }) {
  if (tier === 0) return null;
  return (
    <EffectComposer multisampling={Math.min(MSAA[tier], probe().maxSamples)} enableNormalPass={false}>
      <Bloom mipmapBlur luminanceThreshold={glow.threshold ?? 0.55} luminanceSmoothing={0.25}
        intensity={(glow.intensity ?? 1) * (tier === 2 ? 1 : 0.85)} radius={glow.radius ?? 0.7} levels={tier === 2 ? 6 : 4} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}

/**
 * Every 3D scene renders through this: it picks pixel density, anti-aliasing, bloom and
 * shadow quality for the device, steps down when frames drop, pauses off-screen, and
 * swaps in a flat backdrop when WebGL is missing or the scene crashes.
 */
export function GameCanvas({ children, glow, fallback, className, shadows, ...rest }: Omit<CanvasProps, "dpr" | "gl" | "frameloop" | "shadows"> & {
  glow?: Glow | false; fallback?: ReactNode; shadows?: boolean;
}) {
  const tier = useTier();
  const decline = useGfx((s) => s.decline);
  const incline = useGfx((s) => s.incline);
  const [ref, live, [w, h]] = useOnScreen<HTMLDivElement>();
  const flat = fallback ?? <div className="gfx-fallback" />;
  const gpu = probe();
  if (!gpu.webgl) return <div className={`gfx-root ${className ?? ""}`}>{flat}</div>;

  const device = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;
  // Pick the density that keeps the canvas inside: the tier's cap, its pixel budget, and the
  // largest framebuffer the GPU will allocate. Exceeding that last one is what blacked out
  // Medium/High in Firefox with resistFingerprinting (bloom targets failed to allocate).
  const hardLimit = Math.min((gpu.maxEdge - 8) / Math.max(1, w), (gpu.maxEdge - 8) / Math.max(1, h));
  const wanted = Math.min(device, DPR_CAP[tier], Math.sqrt(PIXEL_BUDGET[tier] / Math.max(1, w * h)));
  // The budget never pushes below native 1x (blurry); only the GPU's hard limit can.
  const dpr = Math.max(0.5, Math.floor(Math.min(hardLimit, Math.max(wanted, Math.min(1, device))) * 20) / 20);
  const post = glow !== false && tier > 0;

  return (
    <div ref={ref} className={`gfx-root ${className ?? ""}`}>
      <Boundary fallback={flat}>
        <Canvas
          {...rest}
          // antialias is fixed at context creation, so a new context when post-processing toggles.
          key={post ? "post" : "flat"}
          dpr={dpr}
          frameloop={live ? "always" : "never"}
          shadows={shadows && tier > 0 ? "soft" : false}
          gl={{
            antialias: !post, // the composer does its own MSAA
            powerPreference: "high-performance",
            stencil: false,
            alpha: false,
            failIfMajorPerformanceCaveat: false,
          }}
          onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", (e) => e.preventDefault())}
        >
          {/* Only steps the tier (auto mode). Nudging DPR every second reallocated every buffer and caused hitches. */}
          <PerformanceMonitor flipflops={2} onDecline={decline} onIncline={incline} />
          <ToneSync post={post} />
          {children}
          {post && <Post tier={tier} glow={glow || {}} />}
        </Canvas>
      </Boundary>
    </div>
  );
}
