"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { areaInfo, envOf, type Assistant, type Env, type OfficeConfig } from "@/lib/assistants";
import { THEME, type Theme } from "./themes";

/* One building, one floor per app. Everything is built from simple shapes and painted textures, so it needs no model files and no fonts. */

const RW = 4.6; // each room's width
const SW = 1.7; // lift shaft
const PW = 1.1; // stone column on each side
const TW = PW * 2 + RW * 2 + SW;
const D = 5;
const SLAB = 0.45;
const RH = 2.85;
const FH = SLAB + RH;
const WARM = "#ffd9a0";

type V3 = [number, number, number];
function Bx({ p, s, c, e, ei = 1, r = 0.7 }: { p: V3; s: V3; c: string; e?: string; ei?: number; r?: number }) {
  return (
    <mesh position={p}>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={r} emissive={e ?? "#000"} emissiveIntensity={e ? ei : 0} />
    </mesh>
  );
}
function Cyl({ p, r, h, c, e, seg = 14 }: { p: V3; r: number; h: number; c: string; e?: string; seg?: number }) {
  return (
    <mesh position={p}>
      <cylinderGeometry args={[r, r, h, seg]} />
      <meshStandardMaterial color={c} roughness={0.7} emissive={e ?? "#000"} emissiveIntensity={e ? 1 : 0} />
    </mesh>
  );
}
function Ball({ p, r, c, e, s = [1, 1, 1] }: { p: V3; r: number; c: string; e?: string; s?: V3 }) {
  return (
    <mesh position={p} scale={s}>
      <sphereGeometry args={[r, 16, 12]} />
      <meshStandardMaterial color={c} roughness={0.7} emissive={e ?? "#000"} emissiveIntensity={e ? 1 : 0} />
    </mesh>
  );
}

function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

/** Text on a plate. neon = lit roof sign; otherwise a floor plaque. */
function Label({ text, sub, w, h, position, neon, on }: { text: string; sub?: string; w: number; h: number; position: V3; neon?: boolean; on?: boolean }) {
  const tex = useMemo(
    () =>
      paint(1024, Math.round((1024 * h) / w), (g, cw, ch) => {
        g.textBaseline = "middle";
        if (neon) {
          g.fillStyle = "#1a1530";
          g.fillRect(0, 0, cw, ch);
          g.textAlign = "center";
          const word = text.toUpperCase();
          let size = ch * 0.56;
          g.font = `700 ${size}px system-ui, sans-serif`;
          while (g.measureText(word).width > cw * 0.9 && size > 20) {
            size -= 4;
            g.font = `700 ${size}px system-ui, sans-serif`;
          }
          g.shadowColor = "#ff6a3d";
          g.shadowBlur = 34;
          g.fillStyle = "#ffe9dc";
          for (let i = 0; i < 3; i++) g.fillText(word, cw / 2, ch / 2);
        } else {
          g.fillStyle = on ? "#c9962f" : "#2a2418";
          g.fillRect(0, 0, cw, ch);
          g.strokeStyle = on ? "#fff1c4" : "#b8923f";
          g.lineWidth = 6;
          g.strokeRect(8, 8, cw - 16, ch - 16);
          g.fillStyle = on ? "#2a1d05" : "#f1dca4";
          g.textAlign = "left";
          g.font = `700 ${ch * 0.5}px system-ui, sans-serif`;
          g.fillText(text.slice(0, 16), ch * 0.5, ch / 2 + 2);
          if (sub) {
            g.textAlign = "right";
            g.font = `600 ${ch * 0.42}px system-ui, sans-serif`;
            g.fillText(sub, cw - ch * 0.5, ch / 2 + 2);
          }
        }
      }),
    [text, sub, w, h, neon, on],
  );
  return (
    <mesh position={position}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  );
}

function useTextures() {
  return useMemo(() => {
    const stone = paint(
      128,
      256,
      (g, w, h) => {
        g.fillStyle = "#1f4a43";
        g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 32) {
          g.fillStyle = "rgba(0,0,0,.25)";
          g.fillRect(0, y, w, 2);
        }
        for (let i = 0; i < 4; i++) {
          g.fillStyle = i % 2 ? "#d9d0bb" : "#bdb39b";
          g.fillRect(i % 2 ? 0 : 0, i * 64, i % 2 ? 78 : 52, 28);
        }
      },
      [1, 1],
    );
    const lattice = paint(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = "#d8aa42";
      g.lineWidth = 7;
      for (let k = -h; k < w + h; k += 32) {
        g.beginPath();
        g.moveTo(k, 0);
        g.lineTo(k + h, h);
        g.moveTo(k + h, 0);
        g.lineTo(k, h);
        g.stroke();
      }
    }, [2, 5]);
    const checker = paint(128, 128, (g, w, h) => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        g.fillStyle = (x + y) % 2 ? "#1c1c1c" : "#ece7da";
        g.fillRect((x * w) / 4, (y * h) / 4, w / 4, h / 4);
      }
    }, [5, 2]);
    const stripes = paint(64, 64, (g, w, h) => {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(0,0,0,.16)";
      g.fillRect(w / 2, 0, w / 2, h);
      g.fillStyle = "rgba(255,255,255,.35)";
      g.fillRect(w / 2 - 3, 0, 3, h);
    }, [10, 1]);
    return { stone, lattice, checker, stripes };
  }, []);
}

/* ---------- people, furniture ---------- */

function Ghost({ seed }: { seed: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = Math.sin(clock.elapsedTime * 1.2 + seed) * 0.02;
  });
  const m = <meshStandardMaterial color="#ffffff" transparent opacity={0.45} emissive="#9ec5ff" emissiveIntensity={0.5} />;
  return (
    <group ref={ref}>
      <mesh position={[0, 0.78, 0]}><capsuleGeometry args={[0.2, 0.42, 4, 10]} />{m}</mesh>
      <mesh position={[0, 1.34, 0]}><sphereGeometry args={[0.2, 16, 12]} />{m}</mesh>
    </group>
  );
}

function Person({ a, seed }: { a: Assistant; seed: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = Math.sin(clock.elapsedTime * 1.6 + seed) * 0.02 + (a.active ? 0 : -0.04);
  });
  return (
    <group ref={ref}>
      <mesh position={[0, 0.78, 0]}>
        <capsuleGeometry args={[0.2, 0.42, 4, 10]} />
        <meshStandardMaterial color={a.look.shirt} roughness={0.8} />
      </mesh>
      <Ball p={[0, 1.34, 0]} r={0.2} c={a.look.skin} />
      <Ball p={[0, 1.42, -0.03]} r={0.21} c={a.look.hair} s={[1, 0.7, 1]} />
      {a.look.headset && <Bx p={[0, 1.36, 0]} s={[0.46, 0.04, 0.05]} c="#222" />}
    </group>
  );
}

function Desk({ x, z, t, person, seed, lit }: { x: number; z: number; t: Theme; person?: boolean; seed: number; lit: boolean }) {
  return (
    <group position={[x, 0, z]}>
      <Bx p={[0, 0.72, 0]} s={[1.3, 0.07, 0.65]} c={t.desk} />
      <Bx p={[-0.58, 0.36, 0]} s={[0.07, 0.72, 0.6]} c={t.leg} />
      <Bx p={[0.58, 0.36, 0]} s={[0.07, 0.72, 0.6]} c={t.leg} />
      <Bx p={[0, 1.05, -0.12]} s={[0.55, 0.34, 0.04]} c="#10131c" e={person || lit ? "#7fd0ff" : "#1b2a44"} ei={person ? 0.9 : 0.25} />
      <Bx p={[0, 0.9, -0.12]} s={[0.06, 0.2, 0.06]} c="#2a2f3a" />
      <Bx p={[0.4, 0.78, 0.05]} s={[0.12, 0.06, 0.12]} c="#e8d9a8" e="#ffd27a" />
      {/* chair */}
      <Bx p={[0, 0.34, 0.62]} s={[0.46, 0.08, 0.46]} c={t.chair} />
      <Bx p={[0, 0.68, 0.84]} s={[0.46, 0.5, 0.06]} c={t.chair} />
      {!person && (
        <group position={[0, 0, 0.62]}>
          <Ghost seed={seed} />
        </group>
      )}
    </group>
  );
}

/** Works at the desk for a while, then walks to the lounge next door, wanders, and comes back. */
function Walker({ a, from, to, seed }: { a: Assistant; from: V3; to: V3; seed: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const ph = (clock.elapsedTime * 0.055 + seed * 0.37) % 1;
    const sm = (k: number) => k * k * (3 - 2 * k);
    let x: number, z: number, sit = 0, face = Math.PI;
    if (ph < 0.4) {
      [x, z, sit] = [from[0], from[2], 1];
    } else if (ph < 0.5) {
      const k = sm((ph - 0.4) / 0.1);
      [x, z] = [from[0] + (to[0] - from[0]) * k, from[2] + (to[2] - from[2]) * k];
      face = Math.atan2(to[0] - from[0], to[2] - from[2]);
    } else if (ph < 0.9) {
      const s = clock.elapsedTime * 0.5 + seed;
      [x, z] = [to[0] + Math.sin(s) * 1.1, to[2] + Math.sin(s * 0.7 + 1) * 0.6];
      face = Math.atan2(Math.cos(s) * 1.1, Math.cos(s * 0.7 + 1) * 0.42);
    } else {
      const k = sm((ph - 0.9) / 0.1);
      [x, z] = [to[0] + (from[0] - to[0]) * k, to[2] + (from[2] - to[2]) * k];
      face = Math.atan2(from[0] - to[0], from[2] - to[2]);
    }
    g.position.set(x, from[1] - sit * 0.14 + (sit ? 0 : Math.abs(Math.sin(clock.elapsedTime * 7 + seed)) * 0.05), z);
    g.rotation.y = face;
  });
  return (
    <group ref={ref}>
      <Person a={a} seed={seed} />
    </group>
  );
}

function Plant({ p, c = "#2f8a45", s = 1 }: { p: V3; c?: string; s?: number }) {
  return (
    <group position={p} scale={s}>
      <Cyl p={[0, 0.18, 0]} r={0.2} h={0.36} c="#a5543a" />
      <Ball p={[0, 0.62, 0]} r={0.32} c={c} s={[1, 1.1, 1]} />
      <Ball p={[0.14, 0.92, 0.05]} r={0.22} c={c} />
      <Ball p={[-0.15, 0.86, -0.04]} r={0.2} c={c} />
    </group>
  );
}

function Lamp({ p, c = WARM }: { p: V3; c?: string }) {
  return (
    <group position={p}>
      <Cyl p={[0, 0.7, 0]} r={0.03} h={1.4} c="#3a3226" />
      <Cyl p={[0, 0.03, 0]} r={0.16} h={0.06} c="#3a3226" />
      <mesh position={[0, 1.45, 0]}>
        <cylinderGeometry args={[0.1, 0.26, 0.3, 14]} />
        <meshStandardMaterial color={c} emissive={c} emissiveIntensity={1.4} />
      </mesh>
    </group>
  );
}

function Sofa({ p, c }: { p: V3; c: string }) {
  return (
    <group position={p}>
      <Bx p={[0, 0.25, 0]} s={[1.7, 0.4, 0.75]} c={c} />
      <Bx p={[0, 0.62, -0.32]} s={[1.7, 0.5, 0.18]} c={c} />
      <Bx p={[-0.85, 0.42, 0]} s={[0.16, 0.5, 0.75]} c={c} />
      <Bx p={[0.85, 0.42, 0]} s={[0.16, 0.5, 0.75]} c={c} />
      <Bx p={[-0.4, 0.52, 0.05]} s={[0.35, 0.3, 0.12]} c="#f0c85a" />
    </group>
  );
}

function Shelf({ p, accent }: { p: V3; accent: string }) {
  const cols = ["#c0392b", "#2e86c1", "#f1c40f", "#27ae60", "#8e44ad", accent];
  return (
    <group position={p}>
      <Bx p={[0, 1.05, 0]} s={[1.5, 2.1, 0.34]} c="#4a2f1c" />
      {[0, 1, 2].map((r) => (
        <group key={r}>
          <Bx p={[0, 0.5 + r * 0.62, 0.02]} s={[1.38, 0.5, 0.3]} c="#2a190d" />
          {Array.from({ length: 9 }, (_, k) => (
            <Bx key={k} p={[-0.58 + k * 0.145, 0.5 + r * 0.62, 0.18]} s={[0.09, 0.4 + ((k * 7 + r) % 3) * 0.03, 0.06]} c={cols[(k + r * 2) % cols.length]} />
          ))}
        </group>
      ))}
    </group>
  );
}

/** A little thing that tells you what the floor is dressed as. */
function Deco({ env, p, t }: { env: Env; p: V3; t: Theme }) {
  const tree = (
    <group position={p}>
      <Cyl p={[0, 0.1, 0]} r={0.12} h={0.2} c="#6b4a2b" />
      <mesh position={[0, 0.7, 0]}>
        <coneGeometry args={[0.55, 1.1, 12]} />
        <meshStandardMaterial color="#1f7a3a" />
      </mesh>
      <mesh position={[0, 1.2, 0]}>
        <coneGeometry args={[0.4, 0.8, 12]} />
        <meshStandardMaterial color="#26904a" />
      </mesh>
      {[[0.3, 0.5, 0.3, "#ff4d4d"], [-0.3, 0.75, 0.2, "#ffd84d"], [0.1, 1.0, 0.3, "#4dd2ff"], [-0.15, 0.4, 0.4, "#ffd84d"], [0.2, 1.3, 0.1, "#ff4d4d"]].map(([x, y, z, c], i) => (
        <Ball key={i} p={[x as number, y as number, z as number]} r={0.06} c={c as string} e={c as string} />
      ))}
      <Ball p={[0, 1.65, 0]} r={0.1} c="#ffe27a" e="#ffe27a" />
    </group>
  );
  if (env === "navidad" || env === "nieve") return tree;
  if (env === "playa") return (
    <group position={p}>
      <Cyl p={[0, 0.9, 0]} r={0.03} h={1.8} c="#6b4a2b" />
      <mesh position={[0, 1.8, 0]}><coneGeometry args={[0.9, 0.4, 10]} /><meshStandardMaterial color={t.awning} /></mesh>
    </group>
  );
  if (env === "dulces") return (
    <group position={p}>
      {["#ff6fa3", "#7dd3fc", "#ffe27a", "#b794f4"].map((c, i) => <Ball key={i} p={[(i % 2) * 0.4 - 0.2, 0.2 + Math.floor(i / 2) * 0.4, 0]} r={0.22} c={c} />)}
    </group>
  );
  if (env === "espacio" || env === "neon") return (
    <group position={p}>
      <Cyl p={[0, 0.5, 0]} r={0.05} h={1} c="#444" />
      <Ball p={[0, 1.1, 0]} r={0.32} c={t.chair} e={t.chair} />
    </group>
  );
  if (env === "selva" || env === "campo") return <Plant p={p} c="#2fa14d" s={1.5} />;
  if (env === "castillo") return (
    <group position={p}>
      <Cyl p={[0, 0.7, 0]} r={0.3} h={1.4} c="#8a93a3" />
      <mesh position={[0, 1.6, 0]}><coneGeometry args={[0.42, 0.55, 10]} /><meshStandardMaterial color="#7c1d1d" /></mesh>
    </group>
  );
  return <Plant p={p} s={1.3} />;
}

/* ---------- one floor ---------- */

function Room({ x, wall, t, env, workspace, desks, people, lit, i, stripes }: { stripes: THREE.Texture; x: number; wall: string; t: Theme; env: Env; workspace: boolean; desks: number; people: Assistant[]; lit: boolean; i: number }) {
  const night = !!t.glow;
  const trim = new THREE.Color(wall).multiplyScalar(0.62).getStyle();
  const shown = Math.min(desks, 4);
  return (
    <group position={[x, SLAB, 0]}>
      {/* floor, wall, wainscot */}
      <Bx p={[0, 0.02, 0]} s={[RW, 0.04, D]} c={t.base} />
      <mesh position={[0, RH / 2, -D / 2 + 0.06]}>
        <boxGeometry args={[RW, RH, 0.12]} />
        <meshStandardMaterial color={wall} map={stripes} roughness={0.9} />
      </mesh>
      <Bx p={[-RW / 2 + 0.03, RH / 2, 0]} s={[0.06, RH, D]} c={trim} />
      <Bx p={[RW / 2 - 0.03, RH / 2, 0]} s={[0.06, RH, D]} c={trim} />
      <Bx p={[0, RH - 0.03, 0]} s={[RW, 0.06, D]} c="#2b2230" />
      {/* hanging lamp */}
      <Cyl p={[0, RH - 0.35, 0.4]} r={0.015} h={0.6} c="#222" />
      <mesh position={[0, RH - 0.7, 0.4]}><coneGeometry args={[0.28, 0.24, 14, 1, true]} /><meshStandardMaterial color={WARM} emissive={WARM} emissiveIntensity={1.6} side={THREE.DoubleSide} /></mesh>
      <Bx p={[0, 0.55, -D / 2 + 0.14]} s={[RW, 1.1, 0.06]} c={trim} />
      <Bx p={[0, 1.12, -D / 2 + 0.16]} s={[RW, 0.05, 0.08]} c="#e9dfc6" />
      {/* window with moon */}
      <Bx p={[-0.2, 1.75, -D / 2 + 0.14]} s={[1.3, 1.1, 0.04]} c="#9fd0f0" e={night ? t.chair : "#bfe6ff"} ei={0.5} />
      <Bx p={[-0.2, 1.75, -D / 2 + 0.17]} s={[0.05, 1.1, 0.04]} c="#e9dfc6" />
      <Bx p={[-0.2, 1.75, -D / 2 + 0.17]} s={[1.3, 0.05, 0.04]} c="#e9dfc6" />
      
      <Bx p={[-1.05, 1.75, -D / 2 + 0.2]} s={[0.28, 1.5, 0.08]} c={t.awning} />
      <Bx p={[0.65, 1.75, -D / 2 + 0.2]} s={[0.28, 1.5, 0.08]} c={t.awning} />
      {/* picture */}
      <Bx p={[1.55, 1.8, -D / 2 + 0.15]} s={[0.6, 0.78, 0.05]} c="#8a6a2b" />
      <Bx p={[1.55, 1.8, -D / 2 + 0.18]} s={[0.5, 0.68, 0.03]} c={t.pool} />
      {/* rug */}
      <Bx p={[0, 0.06, 0.2]} s={[RW - 1, 0.04, 2.6]} c={t.chair} />
      <Bx p={[0, 0.085, 0.2]} s={[RW - 1.3, 0.02, 2.3]} c={t.awning} r={0.9} />
      {workspace ? (
        <>
          {Array.from({ length: shown }, (_, k) => {
            const col = k % 2;
            const row = Math.floor(k / 2);
            return <Desk key={k} x={(col ? 1 : -1) * 1.05} z={-1.3 + row * 1.9} t={t} person={!!people[k]} seed={i * 7 + k} lit={lit} />;
          })}
          <Lamp p={[RW / 2 - 0.4, 0, -D / 2 + 0.6]} />
          <Plant p={[-RW / 2 + 0.4, 0, -D / 2 + 0.55]} />
        </>
      ) : (
        <>
          <Shelf p={[-1.3, 0, -D / 2 + 0.35]} accent={t.awning} />
          <Sofa p={[1.0, 0.04, -0.9]} c={t.chair} />
          <Bx p={[1.0, 0.2, 0.2]} s={[0.9, 0.08, 0.5]} c={t.desk} />
          <Lamp p={[2.0, 0, -D / 2 + 0.6]} />
          <Deco env={env} p={[-1.9, 0, 0.9]} t={t} />
        </>
      )}
      <pointLight position={[0, RH - 0.5, 0.4]} intensity={lit ? 5 : 2.5} distance={8} decay={1.6} color={night ? t.chair : WARM} />
    </group>
  );
}

function Floor({ i, cfg, list, focus, onPick, tex }: { i: number; cfg: OfficeConfig; list: Assistant[]; focus: number; onPick: (f: number) => void; tex: ReturnType<typeof useTextures> }) {
  const [hover, setHover] = useState(false);
  const f = cfg.floors[i];
  const env = envOf(cfg, i);
  const t = THEME[env];
  const desks = f.areas.reduce((n, a) => n + a.desks, 0);
  const people = list.filter((a) => areaInfo(cfg, a.areaId)?.floor === i);
  const lit = hover || focus === i;
  const xA = -(SW / 2 + RW / 2);
  const xB = SW / 2 + RW / 2;
  const wall = t.tower;
  const wall2 = new THREE.Color(t.awning).lerp(new THREE.Color(wall), 0.55).getStyle();
  return (
    <group position={[0, i * FH, 0]} onPointerOver={(e) => (e.stopPropagation(), setHover(true), (document.body.style.cursor = "pointer"))} onPointerOut={() => (setHover(false), (document.body.style.cursor = ""))} onClick={(e) => (e.stopPropagation(), e.delta < 6 && onPick(i))}>
      {/* slab with a trim line */}
      <Bx p={[0, SLAB / 2, 0]} s={[TW, SLAB, D + 0.2]} c="#d8d0bc" />
      <Bx p={[0, SLAB - 0.03, D / 2 + 0.12]} s={[TW + 0.1, 0.06, 0.08]} c="#b8923f" />
      <Room stripes={tex.stripes} x={xA} wall={wall} t={t} env={env} workspace desks={desks} people={people} lit={lit} i={i} />
      <Room stripes={tex.stripes} x={xB} wall={wall2} t={t} env={env} workspace={false} desks={desks} people={[]} lit={lit} i={i + 3} />
      {/* frames between rooms and the shaft */}
      {[-(SW / 2), SW / 2].map((x, k) => (
        <Bx key={k} p={[x, SLAB + RH / 2, D / 2 - 0.05]} s={[0.16, RH, 0.2]} c="#e6dfcc" />
      ))}
      {/* lift shaft */}
      <Bx p={[0, SLAB + RH / 2, -D / 2 + 0.3]} s={[SW - 0.1, RH, 0.4]} c="#1b1812" />
      <mesh position={[0, SLAB + RH / 2, -D / 2 + 0.55]}>
        <planeGeometry args={[SW - 0.2, RH]} />
        <meshBasicMaterial map={tex.lattice} transparent toneMapped={false} />
      </mesh>
      <Bx p={[0, SLAB + RH - 0.2, -D / 2 + 0.56]} s={[0.46, 0.22, 0.03]} c="#0f1a12" e="#7dffa5" ei={0.8} />
      {/* stone columns */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (TW / 2 - PW / 2), 0, 0]}>
          <mesh position={[0, FH / 2, 0]}>
            <boxGeometry args={[PW, FH, D + 0.1]} />
            <meshStandardMaterial map={tex.stone} roughness={0.9} />
          </mesh>
          <mesh position={[0, SLAB + RH / 2 + 0.1, D / 2 + 0.06]}>
            <planeGeometry args={[0.46, 1.3]} />
            <meshStandardMaterial color="#9fd0f0" emissive="#bfe6ff" emissiveIntensity={0.35} />
          </mesh>
        </group>
      ))}
      {people.slice(0, 4).map((a, k) => {
        const col = k % 2;
        const row = Math.floor(k / 2);
        const from: V3 = [xA + (col ? 1 : -1) * 1.05, SLAB, -1.3 + row * 1.9 + 0.62];
        const to: V3 = [xB + (k % 2 ? 0.3 : -0.3), SLAB, 0.9 + (k % 3) * 0.2];
        return <Walker key={a.id} a={a} from={from} to={to} seed={i * 5 + k} />;
      })}
      <Label text={f.name} sub={`${people.length}/${desks}`} w={3.2} h={0.36} position={[xA + 0.5, SLAB / 2, D / 2 + 0.17]} on={lit} />
    </group>
  );
}

/* ---------- lift, roof, street ---------- */

function LiftCar({ floors }: { floors: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current || floors < 1) return;
    const span = Math.max(0, floors - 1) * FH;
    const k = (Math.sin(clock.elapsedTime * 0.35) + 1) / 2;
    ref.current.position.y = SLAB + 0.1 + k * span;
  });
  return (
    <group ref={ref} position={[0, SLAB, -D / 2 + 0.95]}>
      <Bx p={[0, 0.75, 0]} s={[1.2, 1.5, 0.7]} c="#2b5a3a" />
      <Bx p={[0, 1.55, 0]} s={[1.3, 0.1, 0.8]} c="#d8aa42" />
      <Bx p={[0, 0.5, 0.05]} s={[0.3, 0.7, 0.2]} c="#b3272d" />
      <Ball p={[0, 1.0, 0.05]} r={0.15} c="#f0c9a0" />
      <Bx p={[0, 1.15, 0.05]} s={[0.3, 0.1, 0.3]} c="#b3272d" />
      <pointLight position={[0, 1.3, 0.5]} intensity={2.5} distance={3.5} color="#ffd9a0" />
    </group>
  );
}

function Roof({ y, name }: { y: number; name: string }) {
  const brick = "#7b3b2e";
  return (
    <group position={[0, y, 0]}>
      <Bx p={[0, 0.12, 0]} s={[TW + 0.5, 0.24, D + 0.5]} c="#d8d0bc" />
      <Bx p={[0, 0.3, D / 2 + 0.2]} s={[TW + 0.4, 0.14, 0.1]} c="#b8923f" />
      {/* balustrade */}
      {Array.from({ length: 18 }, (_, k) => (
        <Bx key={k} p={[-TW / 2 + 0.3 + k * ((TW - 0.6) / 17), 0.55, D / 2 + 0.1]} s={[0.14, 0.45, 0.14]} c="#e6dfcc" />
      ))}
      <Bx p={[0, 0.82, D / 2 + 0.1]} s={[TW, 0.1, 0.22]} c="#e6dfcc" />
      {/* sign frame */}
      <Bx p={[0, 2.2, -D / 2 + 1.0]} s={[TW - 3.2, 1.7, 0.18]} c="#1a1530" />
      {[-1, 1].map((s) => <Bx key={s} p={[s * ((TW - 3.2) / 2), 1.5, -D / 2 + 1.0]} s={[0.12, 2.8, 0.14]} c="#2c2742" />)}
      <Label text={name} w={TW - 3.5} h={1.5} position={[0, 2.2, -D / 2 + 1.11]} neon />
      <pointLight position={[0, 2.4, -D / 2 + 2]} intensity={6} distance={9} color="#ff8a5c" />
      {/* clock tower */}
      <Bx p={[0, 2.0, -D / 2 + 0.1]} s={[1.8, 4.0, 0.7]} c="#243a36" />
      <mesh position={[0, 4.4, -D / 2 + 0.1]}><coneGeometry args={[1.25, 0.9, 4]} /><meshStandardMaterial color="#1f4a43" /></mesh>
      <Ball p={[0, 3.5, -D / 2 + 0.5]} r={0.3} c="#fff3d0" e="#ffe9b0" s={[1, 1, 0.2]} />
      {/* chimneys */}
      {[-TW / 2 + 1.3, -TW / 2 + 2.4, TW / 2 - 1.3].map((x, k) => (
        <group key={k} position={[x, 0.24, -D / 2 + 1.1]}>
          <Bx p={[0, 0.6, 0]} s={[0.6, 1.2, 0.6]} c={brick} />
          <Bx p={[0, 1.25, 0]} s={[0.76, 0.14, 0.76]} c="#d8d0bc" />
        </group>
      ))}
      {/* water tank */}
      <group position={[TW / 2 - 2.6, 0.24, -D / 2 + 1.2]}>
        {[[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].map(([a, b], k) => <Cyl key={k} p={[a, 0.7, b]} r={0.04} h={1.4} c="#2c2742" />)}
        <Cyl p={[0, 1.8, 0]} r={0.62} h={1.0} c="#7a4b2a" seg={16} />
        <mesh position={[0, 2.5, 0]}><coneGeometry args={[0.72, 0.45, 16]} /><meshStandardMaterial color="#2c2742" /></mesh>
      </group>
      {/* flag */}
      <Cyl p={[TW / 2 - 0.5, 1.6, -D / 2 + 0.5]} r={0.03} h={3.2} c="#c9c2b0" />
      <Bx p={[TW / 2 - 0.15, 2.95, -D / 2 + 0.5]} s={[0.7, 0.4, 0.03]} c="#d94b3a" />
    </group>
  );
}

function Street({ tex }: { tex: ReturnType<typeof useTextures> }) {
  const post = (x: number) => (
    <group position={[x, 0, D / 2 + 2.3]}>
      <Cyl p={[0, 1.4, 0]} r={0.05} h={2.8} c="#1a1d24" />
      <Bx p={[0, 2.95, 0]} s={[0.34, 0.42, 0.34]} c="#ffe7b0" e="#ffd27a" ei={1.6} />
      <pointLight position={[0, 2.9, 0.3]} intensity={5} distance={7} color="#ffd9a0" />
    </group>
  );
  const topiary = (x: number) => (
    <group position={[x, 0, D / 2 + 1.6]}>
      <Cyl p={[0, 0.5, 0]} r={0.06} h={1} c="#5a3a1e" />
      <Ball p={[0, 1.3, 0]} r={0.62} c="#1f6a3a" />
      {[[0.3, 1.6, 0.3], [-0.35, 1.2, 0.35], [0.1, 1.0, 0.55], [-0.1, 1.75, 0.2]].map(([a, b, c], k) => <Ball key={k} p={[a, b, c]} r={0.05} c="#ffd84d" e="#ffd84d" />)}
    </group>
  );
  return (
    <group>
      <Bx p={[0, -0.2, 1.4]} s={[TW + 8, 0.4, D + 7]} c="#9aa3b0" />
      <Bx p={[0, -0.02, D / 2 + 2.2]} s={[TW + 6, 0.04, 2.8]} c="#b5bcc8" />
      {/* steps and red carpet */}
      {[0, 1, 2].map((k) => <Bx key={k} p={[0, 0.06 + k * 0.0, D / 2 + 0.55 + (2 - k) * 0.28]} s={[SW + 1.2, 0.12 * (3 - k) * 0.7, 0.28]} c="#cfc7b2" />)}
      <Bx p={[0, 0.2, D / 2 + 1.2]} s={[SW - 0.3, 0.03, 1.5]} c="#9b1b2a" />
      <mesh position={[0, 0.2, D / 2 + 0.35]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[SW, 0.8]} />
        <meshStandardMaterial map={tex.checker} />
      </mesh>
      {post(-TW / 2 - 0.9)}
      {post(TW / 2 + 0.9)}
      {topiary(-TW / 2 - 2.1)}
      {topiary(TW / 2 + 2.1)}
      {/* bench */}
      <group position={[-TW / 2 - 1.3, 0, D / 2 + 3.1]}>
        <Bx p={[0, 0.4, 0]} s={[1.2, 0.08, 0.4]} c="#7a4b2a" />
        <Bx p={[0, 0.7, -0.18]} s={[1.2, 0.4, 0.06]} c="#7a4b2a" />
      </group>
    </group>
  );
}

type Props = { cfg: OfficeConfig; list: Assistant[]; companyName: string; focus: number; onPick: (floor: number) => void; dark: boolean };

export default function BuildingScene({ cfg, list, companyName, focus, onPick }: Props) {
  const tex = useTextures();
  const n = cfg.floors.length;
  const top = n * FH;
  const mid = top / 2 + 1;
  const dist = Math.max(22, top * 1.15 + 15);
  return (
    <Canvas camera={{ position: [dist * 0.22, mid + 0.5, dist], fov: 34 }} gl={{ antialias: true, alpha: true }} style={{ touchAction: "none" }}>
      <ambientLight intensity={1.35} color="#ffffff" />
      <directionalLight position={[10, 22, 18]} intensity={2.1} color="#fff1d6" />
      <hemisphereLight args={["#bfe3ff", "#c9b99a", 0.6]} />
      {[[-0.9, 0.5, 0], [0.5, 0.75, 1], [1.5, 0.45, 0]].map(([x, , s], k) => (
        <group key={k} position={[dist * (x as number) * 0.9, top * 0.8 + 4 + (k % 2) * 4, -34 - k * 4]} scale={1 + (s as number)}>
          <Ball p={[0, 0, 0]} r={2.2} c="#fff" s={[1.6, 0.8, 0.8]} />
          <Ball p={[1.8, -0.2, 0]} r={1.6} c="#fff" s={[1.5, 0.8, 0.8]} />
          <Ball p={[-1.8, -0.3, 0]} r={1.5} c="#fff" s={[1.4, 0.7, 0.8]} />
        </group>
      ))}
      <mesh position={[-dist * 0.7, top * 0.9 + 8, -45]}>
        <sphereGeometry args={[2.4, 24, 18]} />
        <meshBasicMaterial color="#fff4b8" toneMapped={false} />
      </mesh>
      <OrbitControls target={[0, mid, 0]} enablePan={false} minDistance={12} maxDistance={dist * 1.8} minPolarAngle={0.6} maxPolarAngle={1.55} minAzimuthAngle={-1.0} maxAzimuthAngle={1.0} />
      <Street tex={tex} />
      {cfg.floors.map((_, i) => (
        <Floor key={i} i={i} cfg={cfg} list={list} focus={focus} onPick={onPick} tex={tex} />
      ))}
      <LiftCar floors={n} />
      <Roof y={top} name={companyName} />
    </Canvas>
  );
}
