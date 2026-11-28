import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { GameCanvas } from "../../gfx/GameCanvas";
import { Backdrop } from "../../gfx/helpers";
import { budget, useTier } from "../../gfx/quality";

/** One ring per tier along a pipe. Rings open or pinch with capacity; the Big Bottleneck coils around the narrowest. */
export interface PipeState { open: (number | null)[]; narrowest: number | null; ghost: boolean }

const SPAN = 14; // world units across the canvas, so ring i sits at the centre of column i of 7
// The pipe is turned toward the camera so rings read as open ellipses; stretch x so ring i still sits over label i.
const YAW = -0.62;
const STRETCH = 1 / Math.cos(YAW);
const X = (i: number) => (-SPAN / 2 + SPAN / 14 + (SPAN / 7) * i) * STRETCH;
const END = (SPAN / 2) * STRETCH;
const TEAL = new THREE.Color("#3fe0c5");
const AMBER = new THREE.Color("#ffb547");
const MAGENTA = new THREE.Color("#ff4f9a");
const FOG = new THREE.Color("#4a4466");
const PALE = new THREE.Color("#d8d0ff");
// Over-bright copies feed the bloom pass; tone mapping brings them back into range.
const HOT_MAGENTA = MAGENTA.clone().multiplyScalar(2.2);
const HOT_PALE = PALE.clone().multiplyScalar(1.6);

const ringColor = (o: number | null) => (o === null ? FOG : o < 0.9 ? MAGENTA : o < 1.05 ? AMBER : TEAL);
const ringRadius = (o: number | null) => 0.82 * (o === null ? 0.95 : 0.3 + 0.7 * Math.min(1.25, Math.max(0.2, o)));

function FitCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    // Width only: ring i must stay over tier label i below the stage.
    (camera as THREE.OrthographicCamera).zoom = size.width / SPAN;
    camera.updateProjectionMatrix();
  }, [camera, size.width]);
  return null;
}

function Pipe({ state, reduced, N, glow }: { state: PipeState; reduced: boolean; N: number; glow: boolean }) {
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  const coil = useRef<THREE.Mesh>(null);
  const flow = useRef<THREE.InstancedMesh>(null);
  const radii = useRef<number[]>(state.open.map(ringRadius));
  const coilX = useRef(state.narrowest === null ? X(1) : X(state.narrowest));
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const ps = useMemo(() => Array.from({ length: N }, () => ({ x: -END - Math.random() * SPAN, a: Math.random() * Math.PI * 2, r: Math.random(), v: 2 + Math.random() * 2, dead: 0, passed: -1 })), [N]);

  useFrame(({ clock }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const t = clock.elapsedTime;
    state.open.forEach((o, i) => {
      const target = ringRadius(o);
      radii.current[i] += (target - radii.current[i]) * (reduced ? 1 : Math.min(1, dt * 4));
      const m = rings.current[i];
      if (!m) return;
      m.scale.setScalar(radii.current[i]);
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.emissive.copy(ringColor(o));
      mat.emissiveIntensity = (o === null ? 0.2 : 0.9 + (o < 0.9 && !reduced ? 0.6 * Math.sin(t * 6) : 0)) * (glow ? 1.8 : 1);
    });
    if (coil.current) {
      const tx = state.narrowest === null ? X(1) : X(state.narrowest);
      coilX.current += (tx - coilX.current) * (reduced ? 1 : Math.min(1, dt * 2.5));
      const ni = state.narrowest ?? 1;
      coil.current.position.x = coilX.current;
      coil.current.rotation.x = reduced ? 0 : t * 0.8;
      coil.current.scale.setScalar(radii.current[ni] * (1.12 + (reduced ? 0 : 0.04 * Math.sin(t * 3))));
      (coil.current.material as THREE.MeshStandardMaterial).opacity = state.ghost ? 0.35 : 1;
    }
    const f = flow.current;
    if (!f || reduced) return;
    for (let k = 0; k < N; k++) {
      const p = ps[k];
      // which ring is the particle nearest?
      const i = Math.max(0, Math.min(6, Math.round((p.x - X(0)) / ((SPAN / 7) * STRETCH))));
      const near = Math.abs(p.x - X(i)) < 0.55;
      const o = state.open[i];
      const squeeze = near ? Math.min(1, (o ?? 1) * 1.0) : 1;
      if (p.dead > 0) {
        p.dead -= dt;
        p.x -= dt * 0.6;
        if (p.dead <= 0) { p.x = -END - Math.random() * 2; p.passed = -1; }
      } else {
        p.x += p.v * dt * Math.max(0.25, squeeze);
        if (near && p.passed < i) {
          p.passed = i;
          if (o !== null && o < 1 && Math.random() < (1 - o) * 1.4) p.dead = 0.6;
        }
        if (p.x > END + 0.5) { p.x = -END - Math.random(); p.passed = -1; }
      }
      const rr = near ? radii.current[i] * 0.8 * p.r : 0.8 * p.r;
      dummy.position.set(p.x, Math.cos(p.a + p.x * 0.4) * rr, Math.sin(p.a + p.x * 0.4) * rr);
      dummy.scale.setScalar(p.dead > 0 ? 0.05 : 0.035);
      dummy.updateMatrix();
      f.setMatrixAt(k, dummy.matrix);
      f.setColorAt(k, p.dead > 0 ? (glow ? HOT_MAGENTA : MAGENTA) : glow ? HOT_PALE : PALE);
    }
    f.instanceMatrix.needsUpdate = true;
    if (f.instanceColor) f.instanceColor.needsUpdate = true;
  });

  return (
    <group rotation={[0, YAW, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[1.25, 1.25, SPAN * STRETCH * 1.2, 48, 1, true]} />
        <meshBasicMaterial color="#9b8cff" transparent opacity={0.05} side={THREE.BackSide} depthWrite={false} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[1.27, 1.27, SPAN * STRETCH * 1.2, 48, 1, true]} />
        <meshStandardMaterial color="#9b8cff" transparent opacity={0.08} roughness={0.15} metalness={0.4} depthWrite={false} />
      </mesh>
      {state.open.map((_, i) => (
        <mesh key={i} ref={(el) => { rings.current[i] = el; }} position={[X(i), 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[1, 0.09, 16, 64]} />
          <meshStandardMaterial color="#251e44" emissive="#3fe0c5" metalness={0.5} roughness={0.35} toneMapped={!glow} />
        </mesh>
      ))}
      <mesh ref={coil} rotation={[0, Math.PI / 2, 0]}>
        <torusKnotGeometry args={[1, 0.06, 200, 10, 2, 11]} />
        <meshStandardMaterial color="#1a0b1f" emissive="#ff4f9a" emissiveIntensity={glow ? 1.6 : 0.9} transparent toneMapped={!glow} />
      </mesh>
      <instancedMesh ref={flow} args={[undefined, undefined, N]}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial toneMapped={false} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}

function World({ state, reduced }: { state: PipeState; reduced: boolean }) {
  const tier = useTier();
  const N = budget(tier, 900);
  return (
    <>
      <FitCamera />
      <Backdrop base="#0e0a1f" pools={[
        { x: 0.5, y: 0.45, r: 0.5, color: "#5a1b49", a: 0.45 },
        { x: 0.1, y: 0.8, r: 0.4, color: "#2b1f5e", a: 0.5 },
        { x: 0.9, y: 0.2, r: 0.35, color: "#3fe0c5", a: 0.08 },
      ]} />
      <ambientLight intensity={0.5} />
      <pointLight position={[0, 4, 6]} intensity={30} color="#ff4f9a" />
      <directionalLight position={[-4, 3, 5]} intensity={0.8} color="#d8d0ff" />
      <Pipe key={N} state={state} reduced={reduced} N={N} glow={tier > 0} />
    </>
  );
}

export default function BottleneckScene({ state, reduced }: { state: PipeState; reduced: boolean }) {
  return (
    <GameCanvas orthographic camera={{ position: [0, 1.4, 10], zoom: 60, near: 0.1, far: 100 }} glow={{ intensity: 1.2, threshold: 0.7 }} aria-hidden>
      <World state={state} reduced={reduced} />
    </GameCanvas>
  );
}
