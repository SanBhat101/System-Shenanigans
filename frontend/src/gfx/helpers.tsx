import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";

/**
 * Keep a box of `width` x `height` world units in view on any aspect ratio by moving a
 * perspective camera along its line of sight. Portrait phones get pulled back; ultrawide
 * monitors get the base distance.
 */
export function FitPerspective({ width, height, target = [0, 0, 0], base, onFit }: {
  width: number; height: number; target?: [number, number, number]; base: [number, number, number];
  onFit?: (pos: THREE.Vector3) => void;
}) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  useEffect(() => {
    const t = new THREE.Vector3(...target);
    const dir = new THREE.Vector3(...base).sub(t);
    const baseDist = dir.length();
    const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
    const hf = Math.atan(Math.tan(vf) * aspect);
    const need = Math.max(height / 2 / Math.tan(vf), width / 2 / Math.tan(hf));
    const pos = t.clone().add(dir.normalize().multiplyScalar(Math.max(baseDist, need)));
    camera.position.copy(pos);
    camera.lookAt(t);
    camera.updateProjectionMatrix();
    onFit?.(pos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, aspect, width, height, ...target, ...base]);
  return null;
}

/** Fit an orthographic camera's zoom so `width` x `height` world units are always visible. */
export function FitOrtho({ width, height }: { width: number; height: number }) {
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera;
  const size = useThree((s) => s.size);
  useEffect(() => {
    camera.zoom = Math.min(size.width / width, size.height / height);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, width, height]);
  return null;
}

/**
 * Textures are built pixel-by-pixel in JS rather than painted on a 2D canvas: privacy-hardened
 * browsers (Firefox resistFingerprinting, Brave, LibreWolf, Tor) scramble canvas readback, and
 * uploading a canvas to WebGL counts as readback, which turned the backdrop into stripes.
 */
const dataTex = (w: number, h: number, px: Uint8Array, srgb = true) => {
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
};

/** Deterministic hash noise so the grain is identical on every visit. */
const hash = (i: number) => {
  let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};

/**
 * A painted backdrop: soft colour pools plus faint grain, computed once.
 * Costs one texture fetch per pixel, so it is fine on any GPU.
 */
export function Backdrop({ base, pools }: { base: string; pools: { x: number; y: number; r: number; color: string; a: number }[] }) {
  const scene = useThree((s) => s.scene);
  const tex = useMemo(() => {
    const N = 512;
    const px = new Uint8Array(N * N * 4);
    const b = new THREE.Color(base);
    // Colours stay in sRGB byte space so the blend matches what a 2D canvas would paint.
    const toSrgb = (c: THREE.Color) => { const o = c.clone().convertLinearToSRGB(); return [o.r * 255, o.g * 255, o.b * 255]; };
    const bc = toSrgb(b);
    const ps = pools.map((p) => ({ x: p.x * N, y: p.y * N, r: p.r * N, a: p.a, c: toSrgb(new THREE.Color(p.color)) }));
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let r = bc[0], g = bc[1], bl = bc[2];
        for (const p of ps) {
          const d = Math.hypot(x - p.x, y - p.y) / p.r;
          if (d >= 1) continue;
          const k = p.a * (1 - d);
          r += (p.c[0] - r) * k; g += (p.c[1] - g) * k; bl += (p.c[2] - bl) * k;
        }
        // grain hides gradient banding on 8-bit panels
        const n = (hash(y * N + x) - 0.5) * 6;
        // DataTexture rows run bottom-up; flip so pools sit where a canvas would put them.
        const i = ((N - 1 - y) * N + x) * 4;
        px[i] = r + n; px[i + 1] = g + n; px[i + 2] = bl + n; px[i + 3] = 255;
      }
    }
    return dataTex(N, N, px);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, JSON.stringify(pools)]);
  useEffect(() => {
    const prev = scene.background;
    scene.background = tex;
    return () => { scene.background = prev; tex.dispose(); };
  }, [scene, tex]);
  return null;
}

let glowTex: THREE.Texture | null = null;
/** A shared radial falloff for halos and particles. */
export function useGlowTexture() {
  return useMemo(() => {
    if (glowTex) return glowTex;
    const N = 128;
    const px = new Uint8Array(N * N * 4);
    // Same stops as the old canvas gradient: 1 → .65 @ .18 → .16 @ .45 → 0 @ 1, smoothed.
    const stops = [[0, 1], [0.18, 0.65], [0.45, 0.16], [1, 0]];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const d = Math.min(1, Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2));
        let a = 0;
        for (let s = 1; s < stops.length; s++) {
          if (d <= stops[s][0]) {
            const t = (d - stops[s - 1][0]) / (stops[s][0] - stops[s - 1][0]);
            const e = t * t * (3 - 2 * t);
            a = stops[s - 1][1] + (stops[s][1] - stops[s - 1][1]) * e;
            break;
          }
        }
        const i = (y * N + x) * 4;
        px[i] = px[i + 1] = px[i + 2] = 255;
        px[i + 3] = Math.round(a * 255);
      }
    }
    return (glowTex = dataTex(N, N, px));
  }, []);
}
