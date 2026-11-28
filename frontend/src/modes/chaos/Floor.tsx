import { useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three-stdlib";
import { GameCanvas } from "../../gfx/GameCanvas";
import { Backdrop, FitOrtho } from "../../gfx/helpers";
import { useTier, type Tier } from "../../gfx/quality";
import type { ActiveIncident, TycoonContent } from "../../sim/tycoonSim";

// One silhouette per component. Each era has its own material language:
// beige garage kit, dark colo racks, pale cloud slabs, stacked container blocks, thin function wafers, edge pylons.
const SHAPE: Record<string, { size: [number, number, number]; color: string; glow: string }> = {
  tower_pc: { size: [0.5, 0.9, 0.7], color: "#d9cfae", glow: "#3fe0c5" },
  ram_kit: { size: [0.6, 0.12, 0.25], color: "#2f8f5b", glow: "#7dffa8" },
  usb_disk: { size: [0.35, 0.18, 0.5], color: "#6b6f86", glow: "#ffb547" },
  dsl_line: { size: [0.55, 0.3, 0.4], color: "#45406e", glow: "#9b8cff" },
  rack_server: { size: [0.7, 1.9, 0.9], color: "#2a2550", glow: "#3fe0c5" },
  vm_host: { size: [0.7, 2.1, 0.9], color: "#352b5e", glow: "#ffb547" },
  san_array: { size: [1.2, 1.0, 0.9], color: "#2a2550", glow: "#ff9ad0" },
  fiber_uplink: { size: [0.4, 1.4, 0.4], color: "#1f1a3a", glow: "#9b8cff" },
  cloud_vm: { size: [0.9, 0.35, 0.9], color: "#cfe3ff", glow: "#3fe0c5" },
  managed_db: { size: [0.8, 0.8, 0.8], color: "#b9c8f5", glow: "#ffb547" },
  object_store: { size: [0.95, 0.55, 0.6], color: "#e6eefc", glow: "#ff9ad0" },
  cdn: { size: [0.3, 1.1, 0.3], color: "#a9b8ef", glow: "#9b8cff" },
  k8s_node: { size: [0.85, 0.85, 0.85], color: "#2d6cdf", glow: "#f2eeff" },
  redis_cluster: { size: [0.7, 0.5, 0.7], color: "#d9443d", glow: "#ffd1cc" },
  persistent_volume: { size: [0.6, 0.6, 0.6], color: "#4c5a7a", glow: "#ffb547" },
  ingress_gateway: { size: [1.0, 0.7, 0.35], color: "#2a4ea8", glow: "#3fe0c5" },
  function_pool: { size: [0.8, 0.08, 0.8], color: "#ffb547", glow: "#fff2c4" },
  serverless_kv: { size: [0.7, 0.12, 0.7], color: "#e98a3a", glow: "#fff2c4" },
  event_bus: { size: [1.0, 0.1, 0.25], color: "#ff4f9a", glow: "#ffd1e6" },
  edge_pop: { size: [0.35, 1.7, 0.35], color: "#3fe0c5", glow: "#f2eeff" },
  edge_kv: { size: [0.55, 0.9, 0.55], color: "#2fb39c", glow: "#f2eeff" },
  anycast_net: { size: [0.25, 2.2, 0.25], color: "#9b8cff", glow: "#f2eeff" },
};
const FALLBACK = { size: [0.6, 0.6, 0.6] as [number, number, number], color: "#555", glow: "#fff" };
const MAX_PER = 24;
const COLS = 12;
const unitBox = new THREE.BoxGeometry();
let rounded: THREE.BufferGeometry | null = null;
// Bevelled edges catch the light; a unit box keeps instance scaling simple.
const bodyGeometry = (tier: Tier) => (tier === 0 ? unitBox : (rounded ??= new RoundedBoxGeometry(1, 1, 1, 2, 0.07)));

function Kind({ id, n, legacy, dark, reduced, row, gap, rows, tier }: { id: string; n: number; legacy: boolean; dark: boolean; reduced: boolean; row: number; gap: number; rows: number; tier: Tier }) {
  const shape = SHAPE[id] ?? FALLBACK;
  const body = useRef<THREE.InstancedMesh>(null);
  const led = useRef<THREE.InstancedMesh>(null);
  const born = useRef<number[]>([]);
  const shown = Math.min(n, MAX_PER);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const now = performance.now();
    while (born.current.length < shown) born.current.push(born.current.length < 1 && n > 0 ? 0 : now);
    born.current.length = shown;
  }, [shown, n]);

  useFrame(({ clock }) => {
    const b = body.current, l = led.current;
    if (!b || !l) return;
    const now = performance.now();
    const [w, h, d] = shape.size;
    for (let i = 0; i < MAX_PER; i++) {
      if (i >= shown) { dummy.scale.setScalar(0); dummy.updateMatrix(); b.setMatrixAt(i, dummy.matrix); l.setMatrixAt(i, dummy.matrix); continue; }
      const age = reduced ? 1 : Math.min(1, (now - (born.current[i] ?? 0)) / 600);
      const drop = 1 - (1 - age) ** 3;
      const x = (i % COLS) * 1.05 - (COLS * 1.05) / 2;
      const z = (row - (rows - 1) / 2) * gap + Math.floor(i / COLS) * Math.min(0.55, gap * 0.45);
      dummy.position.set(x, h / 2 + (1 - drop) * 3, z);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      b.setMatrixAt(i, dummy.matrix);
      const blink = dark ? 0 : reduced ? 1 : 0.6 + 0.4 * Math.sin(clock.elapsedTime * (3 + (i % 5)) + i);
      dummy.position.set(x, h * 0.75 + (1 - drop) * 3, z + d / 2 + 0.01);
      dummy.scale.set(w * 0.6, 0.05, 0.02);
      dummy.updateMatrix();
      l.setMatrixAt(i, dummy.matrix);
      l.setColorAt(i, tint.set(legacy ? "#6b6f86" : shape.glow).multiplyScalar(blink * (tier > 0 && !legacy ? 2.2 : 1)));
    }
    b.instanceMatrix.needsUpdate = true;
    l.instanceMatrix.needsUpdate = true;
    if (l.instanceColor) l.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={body} args={[bodyGeometry(tier), undefined, MAX_PER]} dispose={null} castShadow receiveShadow>
        <meshStandardMaterial color={legacy ? "#4a4660" : shape.color} roughness={legacy ? 0.8 : 0.45} metalness={legacy ? 0.1 : 0.35} />
      </instancedMesh>
      <instancedMesh ref={led} args={[unitBox, undefined, MAX_PER]} dispose={null}>
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}

function Alarm({ incidents, reduced }: { incidents: ActiveIncident[]; reduced: boolean }) {
  const light = useRef<THREE.PointLight>(null);
  const bad = incidents.some((i) => !i.mitigated);
  useFrame(({ clock }) => {
    if (!light.current) return;
    light.current.intensity = !incidents.length ? 0 : reduced ? 20 : (bad ? 40 : 14) * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 6));
  });
  return <pointLight ref={light} position={[0, 5, 0]} color={bad ? "#ff4f9a" : "#ffb547"} distance={20} />;
}

function World({ components, era, reduced, present, dead, incidents, gap }: {
  components: Record<string, number>; era: number; reduced: boolean; present: TycoonContent["components"];
  dead: boolean; incidents: ActiveIncident[]; gap: number;
}) {
  const tier = useTier();
  const map = tier === 2 ? 2048 : 1024;
  return (
    <>
      <FitOrtho width={15.5} height={10.5} />
      <Backdrop base="#121830" pools={[
        { x: 0.5, y: 0.35, r: 0.6, color: "#1f3a63", a: 0.55 },
        { x: 0.15, y: 0.9, r: 0.4, color: "#3fe0c5", a: 0.08 },
        { x: 0.9, y: 0.1, r: 0.4, color: "#4b2a8a", a: 0.3 },
      ]} />
      <ambientLight intensity={tier > 0 ? 0.35 : 0.55} />
      <directionalLight position={[6, 10, 4]} intensity={1.5} castShadow={tier > 0}
        shadow-mapSize={[map, map]} shadow-bias={-0.0004} shadow-normalBias={0.02}
        shadow-camera-left={-11} shadow-camera-right={11} shadow-camera-top={11} shadow-camera-bottom={-11} shadow-camera-near={1} shadow-camera-far={30} />
      <directionalLight position={[-6, 4, -2]} intensity={0.35} color="#9b8cff" />
      {tier > 0 && (
        <Environment resolution={64} frames={1}>
          <Lightformer form="rect" intensity={1.4} color="#cfe3ff" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
          <Lightformer form="rect" intensity={0.8} color="#3fe0c5" position={[-8, 2, 4]} scale={[6, 3, 1]} />
          <Lightformer form="rect" intensity={0.6} color="#ff4f9a" position={[8, 2, -4]} scale={[6, 3, 1]} />
        </Environment>
      )}
      <Alarm incidents={incidents} reduced={reduced} />
      <gridHelper args={[16, 16, "#3fe0c5", "#33447e"]} position={[0, 0.004, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[16, 16]} />
        <meshStandardMaterial color="#1c2650" roughness={0.6} metalness={0.2} />
      </mesh>
      {/* raised floor edge so the room has a footprint */}
      <mesh position={[0, -0.165, 0]}>
        <boxGeometry args={[16.3, 0.3, 16.3]} />
        <meshStandardMaterial color="#10162d" roughness={0.7} />
      </mesh>
      {present.map((c, k) => (
        <Kind key={c.id} id={c.id} n={components[c.id] ?? 0} legacy={c.era < era} dark={dead && k % 2 === 0} reduced={reduced} row={k} gap={gap} rows={present.length} tier={tier} />
      ))}
    </>
  );
}

export default function Floor({ content, components, era, incidents, reduced }: {
  content: TycoonContent; components: Record<string, number>; era: number; incidents: ActiveIncident[]; reduced: boolean;
}) {
  const dead = incidents.some((i) => (i.id === "instance_death" || i.id === "az_outage" || i.id === "crashloop") && !i.mitigated);
  // Rows for what you own, oldest era at the back. Rows tighten as the floor fills up.
  const present = content.components.filter((c) => (components[c.id] ?? 0) > 0);
  const gap = Math.min(1.25, 10 / Math.max(1, present.length));
  return (
    <GameCanvas orthographic camera={{ position: [10, 10, 10], zoom: 46, near: 0.1, far: 100 }} shadows glow={{ intensity: 0.9, threshold: 0.75 }} aria-hidden>
      <World components={components} era={era} reduced={reduced} present={present} dead={dead} incidents={incidents} gap={gap} />
    </GameCanvas>
  );
}
