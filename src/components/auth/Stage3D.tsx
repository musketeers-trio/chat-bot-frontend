"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";

/** How the scene feels, driven by what the person is doing in the form. */
export type Vibe = "idle" | "typing" | "thinking" | "error" | "ok";

const TARGET: Record<Vibe, { energy: number; speed: number; hue: number }> = {
  idle: { energy: 1, speed: 0.55, hue: 0 },
  typing: { energy: 1.5, speed: 0.9, hue: 0 },
  thinking: { energy: 1.9, speed: 2.4, hue: 0 },
  error: { energy: 2.6, speed: 3.2, hue: 1 },
  ok: { energy: 0.5, speed: 1.2, hue: 2 },
};

const VERT = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform vec2 uPointer;
  uniform float uSize;
  varying float vFade;
  varying float vLift;
  void main() {
    vec3 p = position;
    float t = uTime;
    // slow rolling swell
    float h = sin(p.x * 0.55 + t) * 0.22 + sin(p.z * 0.7 - t * 0.8) * 0.2 + sin((p.x + p.z) * 0.35 + t * 0.5) * 0.18;
    // ripple that spreads from the cursor
    float d = distance(p.xz, uPointer);
    h += sin(d * 3.2 - t * 3.0) * exp(-d * 0.55) * 0.55;
    h *= uEnergy;
    p.y += h;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * (1.0 / -mv.z) * (1.0 + h * 0.6);
    vFade = smoothstep(30.0, 8.0, -mv.z);
    vLift = clamp(h * 1.8 + 0.55, 0.0, 1.0);
  }
`;
const FRAG = /* glsl */ `
  uniform vec3 uLow;
  uniform vec3 uHigh;
  uniform float uAlpha;
  varying float vFade;
  varying float vLift;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c);
    if (r > 0.5) discard;
    float a = smoothstep(0.5, 0.15, r) * vFade * uAlpha;
    gl_FragColor = vec4(mix(uLow, uHigh, vLift), a);
  }
`;

const PALETTE = {
  dark: { low: "#5a78ff", high: "#e4eaff", alpha: 0.95, size: 62, error: "#ff7a66", ok: "#5cf2b4" },
  light: { low: "#2b4cff", high: "#0a0c1b", alpha: 0.5, size: 30, error: "#d93a26", ok: "#0e9f6e" },
};

function Field({ vibe, dark, pointer }: { vibe: Vibe; dark: boolean; pointer: React.RefObject<[number, number]> }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const group = useRef<THREE.Group>(null);
  const geo = useMemo(() => {
    const nx = 150;
    const nz = 90;
    const arr = new Float32Array(nx * nz * 3);
    let i = 0;
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        arr[i++] = (x / (nx - 1) - 0.5) * 30;
        arr[i++] = 0;
        arr[i++] = (z / (nz - 1) - 0.5) * 18;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uEnergy: { value: 1 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uSize: { value: 62 },
      uLow: { value: new THREE.Color() },
      uHigh: { value: new THREE.Color() },
      uAlpha: { value: 0.9 },
    }),
    [],
  );
  const cur = useRef({ energy: 1, speed: 0.55, t: 0 });
  const tmp = useMemo(() => new THREE.Color(), []);

  useFrame((_, dt) => {
    const k = TARGET[vibe];
    const c = cur.current;
    c.energy = THREE.MathUtils.damp(c.energy, k.energy, 2.2, dt);
    c.speed = THREE.MathUtils.damp(c.speed, k.speed, 2.2, dt);
    c.t += dt * c.speed;
    const [px, py] = pointer.current ?? [0, 0];
    const u = mat.current?.uniforms;
    if (!u) return;
    u.uTime.value = c.t;
    u.uEnergy.value = c.energy;
    u.uPointer.value.set(THREE.MathUtils.damp(u.uPointer.value.x, px * 9, 6, dt), THREE.MathUtils.damp(u.uPointer.value.y, 1 + py * 4, 6, dt));
    const pal = PALETTE[dark ? "dark" : "light"];
    u.uLow.value.set(pal.low);
    u.uHigh.value.set(pal.high);
    // error turns the field coral, success turns it mint
    if (k.hue === 1) u.uHigh.value.lerp(tmp.set(pal.error), 0.9);
    if (k.hue === 2) u.uHigh.value.lerp(tmp.set(pal.ok), 0.9);
    u.uAlpha.value = pal.alpha;
    u.uSize.value = pal.size;
    if (group.current) group.current.rotation.z = THREE.MathUtils.damp(group.current.rotation.z, -px * 0.05, 2, dt);
  });

  return (
    <group ref={group} position={[0, -0.6, 0]}>
      <points geometry={geo}>
        <shaderMaterial ref={mat} vertexShader={VERT} fragmentShader={FRAG} uniforms={uniforms} transparent depthWrite={false} blending={dark ? THREE.AdditiveBlending : THREE.NormalBlending} />
      </points>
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

/** Real-time 3D backdrop for the login: a field of light that swells, ripples from the cursor and reacts to the form. */
export default function Stage3D({ vibe, dark }: { vibe: Vibe; dark: boolean }) {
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
      <Canvas dpr={[1, 1.75]} camera={{ position: [0, 3.4, 10], fov: 42, near: 0.1, far: 60 }} onCreated={({ camera }) => camera.lookAt(0, -1.1, 0)} gl={{ alpha: true, antialias: true }}>
        <Field vibe={vibe} dark={dark} pointer={pointer} />
      </Canvas>
    </div>
  );
}
