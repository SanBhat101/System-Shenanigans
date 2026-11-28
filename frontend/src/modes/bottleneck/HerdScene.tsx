import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { GameCanvas } from "../../gfx/GameCanvas";
import { Backdrop, FitPerspective, useGlowTexture } from "../../gfx/helpers";
import { budget, useTier } from "../../gfx/quality";

export interface HerdPulse { rps: number; served: number; midnight: boolean }

const SHIELD_X = -2.6;
const AMBER = new THREE.Color("#ffb547");
const MAGENTA = new THREE.Color("#ff4f9a");
const PALE = new THREE.Color("#a79fcb");
const boost = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);

function Swarm({ pulse, N, glow }: { pulse: MutableRefObject<HerdPulse>; N: number; glow: boolean }) {
  const [cPale, cAmber, cMag] = useMemo(() => glow ? [boost(PALE, 1.5), boost(AMBER, 2.4), boost(MAGENTA, 2.2)] : [PALE, AMBER, MAGENTA], [glow]);
  const halo = useRef<THREE.SpriteMaterial>(null);
  const glowTex = useGlowTexture();
  const mesh = useRef<THREE.InstancedMesh>(null);
  const shield = useRef<THREE.Mesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const p = useMemo(() => {
    const a = Array.from({ length: N }, () => ({ x: 99, y: 0, z: 0, v: 0, state: 0 as 0 | 1 | 2, life: 0 }));
    return a;
  }, [N]);
  const hit = useRef(0);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const m = mesh.current;
    if (!m) return;
    const { rps, served, midnight } = pulse.current;
    // Spawn rate scales with the particle budget so the swarm reads the same on every tier.
    let spawn = (rps / 1300) * dt * 900 * (N / 1400);
    for (let i = 0; i < N; i++) {
      const q = p[i];
      if (q.x > 50 && spawn > 0) {
        spawn -= 1;
        q.x = 7 + Math.random() * 2; q.y = (Math.random() - 0.5) * 3.2; q.z = (Math.random() - 0.5) * 2;
        q.v = 3 + Math.random() * 3 + (midnight ? 3 : 0); q.state = 0; q.life = 0;
      }
      if (q.x > 50) { dummy.position.set(0, 0, -100); dummy.scale.setScalar(0); }
      else {
        q.x -= q.v * dt;
        if (q.state === 0 && q.x <= SHIELD_X) {
          q.state = Math.random() < served ? 1 : 2;
          if (q.state === 2) hit.current = 1;
        }
        if (q.state === 1) { q.life += dt; q.v *= 0.82; q.y += (Math.random() - 0.5) * dt * 4; if (q.life > 0.35) q.x = 99; }
        if (q.state === 2 && q.x < -7) q.x = 99;
        dummy.position.set(q.x, q.y, q.z);
        const s = q.state === 1 ? Math.max(0, 0.09 * (1 - q.life / 0.35)) : 0.07;
        dummy.scale.set(s * (q.state === 0 ? 2.2 : 1), s, s);
        m.setColorAt(i, q.state === 0 ? cPale : q.state === 1 ? cAmber : cMag);
      }
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    if (shield.current) {
      hit.current = Math.max(0, hit.current - dt * 3);
      const mat = shield.current.material as THREE.MeshBasicMaterial;
      mat.color.copy(AMBER).lerp(MAGENTA, hit.current);
      mat.opacity = (0.18 + served * 0.25 + hit.current * 0.3) * (glow ? 0.4 : 1);
      if (halo.current) { halo.current.color.copy(mat.color); halo.current.opacity = (0.25 + served * 0.3 + hit.current * 0.4) * (glow ? 0.6 : 1); }
    }
  });

  return (
    <>
      <instancedMesh ref={mesh} args={[undefined, undefined, N]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial toneMapped={false} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
      <sprite position={[SHIELD_X - 0.4, 0, -0.2]} scale={[3, 6.5, 1]}>
        <spriteMaterial ref={halo} map={glowTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      <mesh ref={shield} position={[SHIELD_X - 0.4, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <circleGeometry args={[2.2, 6, 0, Math.PI * 2]} />
        <meshBasicMaterial transparent opacity={0.3} side={THREE.DoubleSide} toneMapped={false} depthWrite={false} />
      </mesh>
      <mesh position={[SHIELD_X - 0.4, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <ringGeometry args={[2.12, 2.22, 6]} />
        <meshBasicMaterial color={glow ? boost(AMBER, 2) : AMBER} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh position={[SHIELD_X - 1.6, 0, 0]}>
        <octahedronGeometry args={[0.6]} />
        <meshStandardMaterial color="#352b5e" emissive="#ffb547" emissiveIntensity={glow ? 1.1 : 0.5} metalness={0.6} roughness={0.3} flatShading />
      </mesh>
    </>
  );
}

function World({ pulse }: { pulse: MutableRefObject<HerdPulse> }) {
  const tier = useTier();
  const N = budget(tier, 1400);
  return (
    <>
      <Backdrop base="#140f28" pools={[
        { x: 0.85, y: 0.5, r: 0.5, color: "#5a1b49", a: 0.45 },
        { x: 0.25, y: 0.5, r: 0.4, color: "#ffb547", a: 0.1 },
        { x: 0.5, y: 1.0, r: 0.6, color: "#2b1f5e", a: 0.5 },
      ]} />
      <FitPerspective base={[0, 0.6, 7]} width={11} height={5} />
      <ambientLight intensity={0.6} />
      <pointLight position={[-4, 1, 3]} intensity={10} color="#ffb547" />
      <Swarm key={N} pulse={pulse} N={N} glow={tier > 0} />
    </>
  );
}

export default function HerdScene({ pulse }: { pulse: MutableRefObject<HerdPulse> }) {
  return (
    <GameCanvas camera={{ position: [0, 0.6, 7], fov: 50 }} glow={{ intensity: 1.15, threshold: 0.65 }} aria-hidden>
      <World pulse={pulse} />
    </GameCanvas>
  );
}
