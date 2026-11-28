import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Float, Lightformer, Sparkles, Stars } from "@react-three/drei";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { gsap } from "../anim/motion";
import { GameCanvas } from "../gfx/GameCanvas";
import { Backdrop, FitPerspective, useGlowTexture } from "../gfx/helpers";
import { budget, useTier, type Tier } from "../gfx/quality";
import { MODES, type ModeId } from "./modes";

// Left, back, right: nothing sits between the camera and the station.
const PORTAL_ANGLE: Record<ModeId, number> = { bottleneck: Math.PI, womm: (3 * Math.PI) / 2, chaos: 0 };
const PORTAL_Y: Record<ModeId, number> = { bottleneck: 0, womm: 1.9, chaos: 0 };
const ORBIT = 3.1;
const LIFT = 0.8;
const BASE: [number, number, number] = [0, 3.4, 8.6];
const AMBER = "#ffb547";

// Hull silhouette, revolved: a waisted spindle with a docking collar. The control points are run
// through a spline so the profile is a smooth curve, not 12 straight facets with corners.
const HULL = (() => {
  const ctrl = [
    [0.0, -1.55], [0.22, -1.5], [0.42, -1.25], [0.58, -0.95], [0.5, -0.6], [0.62, -0.2],
    [0.66, 0.2], [0.5, 0.55], [0.58, 0.9], [0.4, 1.25], [0.18, 1.45], [0.0, 1.5],
  ].map(([x, y]) => new THREE.Vector3(x, y, 0));
  return new THREE.CatmullRomCurve3(ctrl, false, "centripetal").getSpacedPoints(72)
    .map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
})();

function Windows({ y, r, n, tier }: { y: number; r: number; n: number; tier: Tier }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const count = tier === 0 ? Math.round(n / 2) : n;
  useLayoutEffect(() => {
    {
      const m = mesh.current;
      if (!m) return;
      const d = new THREE.Object3D();
      const c = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        d.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        d.rotation.set(0, -a, 0);
        d.updateMatrix();
        m.setMatrixAt(i, d.matrix);
        // most lit warm, a few cold or dark, like a lived-in station
        const k = (i * 7919) % 11;
        m.setColorAt(i, c.set(k < 7 ? AMBER : k < 9 ? "#9be8ff" : "#2a2350").multiplyScalar(k < 9 && tier > 0 ? 2.2 : 1));
      }
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [count, r, y, tier]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]}>
      <boxGeometry args={[0.04, 0.05, 0.09]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function Station({ reduced, tier }: { reduced: boolean; tier: Tier }) {
  const g = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Group>(null);
  const beacon = useRef<THREE.MeshBasicMaterial>(null);
  const glow = useGlowTexture();
  const seg = tier === 0 ? 64 : 96;
  useFrame(({ clock }, dt) => {
    if (reduced) return;
    if (g.current) g.current.rotation.y += dt * 0.08;
    if (ring.current) ring.current.rotation.y -= dt * 0.3;
    if (beacon.current) beacon.current.color.set("#ff4f9a").multiplyScalar(clock.elapsedTime % 1.6 < 0.12 ? (tier > 0 ? 5 : 1.4) : 0.35);
  });
  return (
    <group ref={g}>
      <mesh>
        <latheGeometry args={[HULL, seg]} />
        <meshStandardMaterial color="#8d82e6" metalness={0.65} roughness={0.32} emissive="#1d1640" />
      </mesh>
      {[-0.9, 0, 0.9].map((y) => (
        <group key={y} position={[0, y, 0]}>
          <mesh>
            <cylinderGeometry args={[0.95, 0.95, 0.12, seg]} />
            <meshStandardMaterial color="#3a3170" metalness={0.75} roughness={0.28} />
          </mesh>
          <Windows y={0} r={0.955} n={y === 0 ? 40 : 28} tier={tier} />
        </group>
      ))}
      {/* habitat ring on spokes */}
      <group ref={ring}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.65, 0.075, 16, 160]} />
          <meshStandardMaterial color="#4d4384" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.65, 0.028, 8, 160]} />
          <meshBasicMaterial color={new THREE.Color(AMBER).multiplyScalar(tier > 0 ? 2.4 : 1)} toneMapped={false} />
        </mesh>
        {[0, 1, 2, 3].map((k) => (
          <mesh key={k} rotation={[0, (k * Math.PI) / 4, Math.PI / 2]}>
            <cylinderGeometry args={[0.025, 0.025, 3.3, 10]} />
            <meshStandardMaterial color="#6a5fb8" metalness={0.8} roughness={0.35} />
          </mesh>
        ))}
      </group>
      {/* spire and beacon */}
      <mesh position={[0, 1.95, 0]}>
        <cylinderGeometry args={[0.015, 0.04, 0.9, 12]} />
        <meshStandardMaterial color="#b9b0f5" metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh position={[0, 2.42, 0]}>
        <sphereGeometry args={[0.045, 16, 16]} />
        <meshBasicMaterial ref={beacon} color="#ff4f9a" toneMapped={false} />
      </mesh>
      <sprite position={[0, 2.42, 0]} scale={0.5}>
        <spriteMaterial map={glow} color="#ff4f9a" transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      {/* core glow so the waist reads even without bloom */}
      <sprite scale={[3.2, 3.2, 1]}>
        <spriteMaterial map={glow} color={AMBER} transparent opacity={0.16} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[ORBIT, 0.008, 4, 256]} />
        <meshBasicMaterial color="#6a5fb8" transparent opacity={0.55} />
      </mesh>
    </group>
  );
}

function Portal({ id, color, active, onPick, tier }: { id: ModeId; color: string; active: boolean; onPick: (id: ModeId) => void; tier: Tier }) {
  const m = useRef<THREE.Group>(null);
  const halo = useRef<THREE.SpriteMaterial>(null);
  const core = useRef<THREE.MeshBasicMaterial>(null);
  const glow = useGlowTexture();
  const hot = useMemo(() => new THREE.Color(color).multiplyScalar(tier > 0 ? 2.6 : 1), [color, tier]);
  const a = PORTAL_ANGLE[id];
  useFrame((_, dt) => {
    if (!m.current) return;
    const target = active ? 1.35 : 1;
    m.current.scale.setScalar(THREE.MathUtils.damp(m.current.scale.x, target, 8, dt));
    m.current.rotation.y += dt * (active ? 1.4 : 0.3);
    if (halo.current) halo.current.opacity = THREE.MathUtils.damp(halo.current.opacity, active ? 0.9 : 0.4, 6, dt);
    if (core.current) core.current.opacity = THREE.MathUtils.damp(core.current.opacity, active ? 0.55 : 0.2, 6, dt);
  });
  return (
    <Float speed={1.4} floatIntensity={0.4} rotationIntensity={0}>
      <group position={[Math.cos(a) * ORBIT, PORTAL_Y[id], Math.sin(a) * ORBIT]}>
        <sprite scale={2.6}>
          <spriteMaterial ref={halo} map={glow} color={color} transparent opacity={0.4} depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
        <group ref={m}
          onClick={(e) => { e.stopPropagation(); onPick(id); }}
          onPointerOver={() => (document.body.style.cursor = "pointer")}
          onPointerOut={() => (document.body.style.cursor = "")}>
          <mesh>
            <torusGeometry args={[0.55, 0.1, 24, 96]} />
            <meshStandardMaterial color={color} metalness={0.5} roughness={0.25} emissive={color} emissiveIntensity={active ? 2.2 : 0.9} toneMapped={false} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.43, 0.012, 6, 64]} />
            <meshBasicMaterial color={hot} toneMapped={false} />
          </mesh>
          <mesh>
            <circleGeometry args={[0.46, 48]} />
            <meshBasicMaterial ref={core} map={glow} color={color} transparent opacity={0.2} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
          {/* a generous invisible hit area for touch */}
          <mesh visible={false}>
            <sphereGeometry args={[0.9, 8, 8]} />
          </mesh>
        </group>
      </group>
    </Float>
  );
}

function Rig({ flyTo, reduced, onArrive }: { flyTo: ModeId | null; reduced: boolean; onArrive: () => void }) {
  const { camera } = useThree();
  const started = useRef<ModeId | null>(null);
  if (flyTo && started.current !== flyTo) {
    started.current = flyTo;
    const a = PORTAL_ANGLE[flyTo];
    const p = new THREE.Vector3(Math.cos(a) * ORBIT, PORTAL_Y[flyTo] + LIFT, Math.sin(a) * ORBIT);
    if (reduced) onArrive();
    else {
      const look = { x: 0, y: LIFT, z: 0 };
      gsap.timeline({ onComplete: onArrive })
        .to(look, { x: p.x, y: p.y, z: p.z, duration: 0.5, ease: "power2.inOut", onUpdate: () => camera.lookAt(look.x, look.y, look.z) })
        .to(camera.position, { x: p.x * 1.02, y: p.y + 0.05, z: p.z * 1.02 + 0.01, duration: 0.9, ease: "power3.in", onUpdate: () => camera.lookAt(look.x, look.y, look.z) }, "-=0.15");
    }
  }
  return null;
}

function World({ active, flyTo, reduced, onPick, onArrive }: {
  active: ModeId | null; flyTo: ModeId | null; reduced: boolean; onPick: (id: ModeId) => void; onArrive: () => void;
}) {
  const tier = useTier();
  const deck = useRef<THREE.Group>(null);
  useFrame(({ pointer }, dt) => {
    const g = deck.current;
    if (!g || reduced || flyTo) return;
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, pointer.x * 0.12, 3, dt);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -pointer.y * 0.04, 3, dt);
  });
  return (
    <>
      <Backdrop base="#140f29" pools={[
        { x: 0.25, y: 0.3, r: 0.55, color: "#4b2a8a", a: 0.55 },
        { x: 0.8, y: 0.25, r: 0.45, color: "#7a2357", a: 0.35 },
        { x: 0.6, y: 0.85, r: 0.6, color: "#173a5c", a: 0.4 },
        { x: 0.5, y: 0.5, r: 0.25, color: AMBER, a: 0.08 },
      ]} />
      <fog attach="fog" args={["#140f29", 10, 26]} />
      <FitPerspective base={BASE} target={[0, LIFT, 0]} width={8.4} height={5.4} />
      <ambientLight intensity={0.25} />
      <pointLight position={[0, 0.8, 3]} intensity={16} color={AMBER} distance={10} />
      <directionalLight position={[4, 6, 3]} intensity={1.3} color="#d8d0ff" />
      <directionalLight position={[-5, -2, -4]} intensity={0.6} color="#ff4f9a" />
      {tier > 0 && (
        <Environment resolution={tier === 2 ? 128 : 64} frames={1}>
          <Lightformer form="ring" intensity={2.5} color={AMBER} position={[0, 0, 4]} scale={3} />
          <Lightformer form="rect" intensity={1.6} color="#9b8cff" position={[-5, 3, -2]} scale={[4, 6, 1]} />
          <Lightformer form="rect" intensity={1.2} color="#ff4f9a" position={[5, -2, -3]} scale={[4, 4, 1]} />
          <Lightformer form="rect" intensity={0.8} color="#3fe0c5" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        </Environment>
      )}
      <Stars radius={60} depth={30} count={reduced ? 800 : budget(tier, 3200)} factor={3} saturation={0.4} fade speed={reduced ? 0 : 0.6} />
      {tier > 0 && !reduced && <Sparkles count={budget(tier, 80)} scale={[10, 5, 10]} size={2.2} speed={0.25} opacity={0.5} color="#d8d0ff" position={[0, LIFT, 0]} />}
      <group ref={deck}>
        <group position={[0, LIFT, 0]}>
          <Station reduced={reduced} tier={tier} />
          {MODES.map((m) => <Portal key={m.id} id={m.id} color={m.color} active={active === m.id} onPick={onPick} tier={tier} />)}
        </group>
      </group>
      <Rig flyTo={flyTo} reduced={reduced} onArrive={onArrive} />
    </>
  );
}

export default function HubScene(props: {
  active: ModeId | null; flyTo: ModeId | null; reduced: boolean; onPick: (id: ModeId) => void; onArrive: () => void;
}) {
  return (
    <GameCanvas camera={{ position: BASE, fov: 42 }} glow={{ intensity: 1.1, threshold: 0.6 }} aria-hidden>
      <World {...props} />
    </GameCanvas>
  );
}
