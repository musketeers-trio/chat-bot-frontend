"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer, MeshDistortMaterial } from "@react-three/drei";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";

/** How the scene feels, driven by what the person is doing in the form. */
export type Vibe = "idle" | "typing" | "thinking" | "error" | "ok";

const TARGET: Record<Vibe, { distort: number; speed: number; spin: number; grow: number }> = {
  idle: { distort: 0.32, speed: 1.1, spin: 0.12, grow: 1 },
  typing: { distort: 0.5, speed: 2.2, spin: 0.25, grow: 1.04 },
  thinking: { distort: 0.7, speed: 4.2, spin: 0.9, grow: 1 },
  error: { distort: 0.95, speed: 6, spin: 0.2, grow: 0.96 },
  ok: { distort: 0.22, speed: 0.8, spin: 1.4, grow: 1.22 },
};

const damp = THREE.MathUtils.damp;

function Scene({ vibe, pointer }: { vibe: Vibe; pointer: React.RefObject<[number, number]> }) {
  const world = useRef<THREE.Group>(null);
  const rings = useRef<THREE.Group>(null);
  const blobA = useRef<THREE.Mesh>(null);
  const blobB = useRef<THREE.Mesh>(null);
  const matA = useRef<{ distort: number; speed: number }>(null);
  const matB = useRef<{ distort: number; speed: number }>(null);
  const dust = useRef<THREE.Points>(null);

  const positions = useMemo(() => {
    const n = 260;
    const a = new Float32Array(n * 3);
    // deterministic scatter (pure render): a golden-angle shell with varying radius
    for (let i = 0; i < n; i++) {
      const r = 2.2 + ((i * 0.6180339) % 1) * 3.4;
      const t = i * 2.399963;
      const y = ((i * 0.7548776) % 1) * 2 - 1;
      const s = Math.sqrt(1 - y * y);
      a[i * 3] = Math.cos(t) * s * r;
      a[i * 3 + 1] = y * r * 0.75;
      a[i * 3 + 2] = Math.sin(t) * s * r - 1;
    }
    return a;
  }, []);

  useFrame((state, dt) => {
    const k = TARGET[vibe];
    const [px, py] = pointer.current ?? [0, 0];
    const t = state.clock.elapsedTime;
    if (world.current) {
      // parallax: the whole world leans toward the cursor
      world.current.rotation.y = damp(world.current.rotation.y, px * 0.35, 3, dt);
      world.current.rotation.x = damp(world.current.rotation.x, -py * 0.25, 3, dt);
      const g = damp(world.current.scale.x, k.grow, 3, dt);
      world.current.scale.setScalar(g);
    }
    if (rings.current) {
      rings.current.rotation.z += dt * k.spin * 0.35;
      rings.current.rotation.y += dt * k.spin * 0.18;
    }
    for (const [mesh, mat, dir] of [
      [blobA.current, matA.current, 1],
      [blobB.current, matB.current, -1],
    ] as const) {
      if (mesh) {
        mesh.rotation.y += dt * 0.15 * dir * (0.4 + k.speed * 0.3);
        mesh.rotation.x += dt * 0.09 * dir;
      }
      if (mat) {
        mat.distort = damp(mat.distort, k.distort, 2.5, dt);
        mat.speed = damp(mat.speed, k.speed, 2.5, dt);
      }
    }
    if (blobA.current) blobA.current.position.y = -1.0 + Math.sin(t * 0.6) * 0.12;
    if (blobB.current) blobB.current.position.y = 1.5 + Math.cos(t * 0.5) * 0.1;
    if (dust.current) dust.current.rotation.y = t * 0.02 + px * 0.1;
  });

  return (
    <group ref={world}>
      {/* liquid chrome: one big blob low right, a small one high left */}
      <mesh ref={blobA} position={[2.2, -1.0, -2.6]} scale={1.15}>
        <icosahedronGeometry args={[1, 64]} />
        <MeshDistortMaterial
          ref={matA as never}
          color="#cdd6ff"
          metalness={0.85}
          roughness={0.22}
          iridescence={1}
          iridescenceIOR={1.7}
          iridescenceThicknessRange={[180, 820]}
          envMapIntensity={1.6}
          distort={0.32}
          speed={1.1}
        />
      </mesh>
      <mesh ref={blobB} position={[-2.5, 1.5, -2.8]} scale={0.55}>
        <icosahedronGeometry args={[1, 48]} />
        <MeshDistortMaterial
          ref={matB as never}
          color="#cdd6ff"
          metalness={0.85}
          roughness={0.25}
          iridescence={1}
          iridescenceIOR={1.5}
          iridescenceThicknessRange={[120, 640]}
          envMapIntensity={1.5}
          distort={0.32}
          speed={1.1}
        />
      </mesh>

      {/* thin orbits around Musk */}
      <group ref={rings} position={[0, 0, -0.6]}>
        {[2.0, 2.45, 3.0].map((r, i) => (
          <mesh key={r} rotation={[1.1 + i * 0.35, i * 0.6, i * 0.9]}>
            <torusGeometry args={[r, 0.008, 8, 220]} />
            <meshBasicMaterial color="#cfd8ff" transparent opacity={0.3 - i * 0.07} />
          </mesh>
        ))}
        {/* three small satellites that ride the rings */}
        <Satellite r={2.0} phase={0} />
        <Satellite r={2.45} phase={2.1} />
        <Satellite r={3.0} phase={4.2} />
      </group>

      <points ref={dust}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#aebcff" size={0.028} sizeAttenuation transparent opacity={0.7} depthWrite={false} />
      </points>

      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={1.6} position={[0, 6, 0]} scale={[16, 16, 1]} rotation-x={Math.PI / 2} color="#dfe6ff" />
        <Lightformer form="rect" intensity={2.4} position={[-6, 1, 3]} scale={[7, 7, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={2.2} position={[6, -1, 3]} scale={[7, 7, 1]} color="#6f8bff" />
        <Lightformer form="circle" intensity={1.8} position={[0, -5, 2]} scale={8} color="#ff9ad5" />
        <Lightformer form="circle" intensity={1.4} position={[0, 2, -6]} scale={8} color="#7ff0d0" />
      </Environment>
    </group>
  );
}

function Satellite({ r, phase }: { r: number; phase: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((s) => {
    const a = s.clock.elapsedTime * 0.5 + phase;
    ref.current?.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
  });
  // the satellite lives in the ring's local frame through its own tilted group
  return (
    <group rotation={[1.1 + (r - 2.0) * 0.5, (r - 2.0) * 0.8, (r - 2.0) * 1.2]}>
      <mesh ref={ref}>
        <sphereGeometry args={[0.045, 16, 16]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  );
}

function canWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Real-time 3D backdrop for the login stage. Skips itself when the device can't or shouldn't run it. */
export default function Stage3D({ vibe }: { vibe: Vibe }) {
  const [ok] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches && canWebGL());
  const pointer = useRef<[number, number]>([0, 0]);
  if (!ok) return null;
  return (
    <div
      className="login__gl"
      aria-hidden
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        pointer.current = [((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1];
      }}
    >
      <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 7], fov: 38 }} gl={{ alpha: true, antialias: true }}>
        <Scene vibe={vibe} pointer={pointer} />
      </Canvas>
    </div>
  );
}
