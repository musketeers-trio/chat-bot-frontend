"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Stars, useGLTF } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { areaInfo, envOf, ZONES, type Assistant, type Env, type OfficeConfig, type ZoneId } from "@/lib/assistants";
import { THEME, type Theme } from "./themes";

/* One building, one floor per app. Everything is built from simple shapes and painted textures, so it needs no model files and no fonts. */

const RW = 4.6; // each room's width
const SW = 1.7; // lift shaft
const PW = 1.1; // stone column on each side
const TW = PW * 2 + RW * 2 + SW;
const D = 5;
const SLAB = 0.45;
const RH = 3.75;
const FH = SLAB + RH;
const WARM = "#ffd9a0";
/** The inner wall of each room ends at z = DOOR_FROM − D/2 … so people walk to the hall along the front lane at z = LANE. */
const DOOR_FROM = 3.9;
const LANE = 2.0;
const LIFT_Z = -D / 2 + 1.3;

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
function Label({ text, sub, w, h, position, neon, on, img }: { img?: HTMLImageElement | null; text: string; sub?: string; w: number; h: number; position: V3; neon?: boolean; on?: boolean }) {
  const tex = useMemo(
    () =>
      paint(1024, Math.round((1024 * h) / w), (g, cw, ch) => {
        g.textBaseline = "middle";
        if (neon) {
          g.fillStyle = "#1a1530";
          g.fillRect(0, 0, cw, ch);
          g.textAlign = "center";
          const word = text.toUpperCase();
          let left = 0;
          if (img && img.width) {
            const k = Math.min((ch * 0.8) / img.height, (cw * 0.28) / img.width);
            const iw = img.width * k;
            const ih = img.height * k;
            left = iw + ch * 0.12;
            g.drawImage(img, cw / 2 - (left + cw * 0.5) / 2 - 0, (ch - ih) / 2, iw, ih);
          }
          let size = ch * 0.56;
          g.font = `700 ${size}px system-ui, sans-serif`;
          while (g.measureText(word).width > (cw - left) * 0.9 && size > 20) {
            size -= 4;
            g.font = `700 ${size}px system-ui, sans-serif`;
          }
          g.shadowColor = "#ff6a3d";
          g.shadowBlur = 34;
          g.fillStyle = "#ffe9dc";
          for (let i = 0; i < 3; i++) g.fillText(word, cw / 2 + left / 2, ch / 2);
        } else {
          g.fillStyle = on ? "#c9962f" : "#2a2418";
          g.fillRect(0, 0, cw, ch);
          g.strokeStyle = on ? "#fff1c4" : "#b8923f";
          g.lineWidth = 6;
          g.strokeRect(8, 8, cw - 16, ch - 16);
          g.fillStyle = on ? "#2a1d05" : "#f1dca4";
          g.textAlign = "left";
          let x0 = ch * 0.5;
          if (img && img.width) {
            const k = Math.min((ch * 0.74) / img.height, (ch * 1.4) / img.width);
            g.drawImage(img, x0, (ch - img.height * k) / 2, img.width * k, img.height * k);
            x0 += img.width * k + ch * 0.25;
          }
          g.font = `700 ${ch * 0.5}px system-ui, sans-serif`;
          g.fillText(text.slice(0, 14), x0, ch / 2 + 2);
          if (sub) {
            g.textAlign = "right";
            g.font = `600 ${ch * 0.42}px system-ui, sans-serif`;
            g.fillText(sub, cw - ch * 0.5, ch / 2 + 2);
          }
        }
      }),
    [text, sub, w, h, neon, on, img],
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
    const wood = paint(256, 256, (g, w, h) => {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? "#e6cfa6" : "#f1dcb6";
        g.fillRect(0, (i * h) / 8, w, h / 8);
        g.fillStyle = "rgba(90,55,20,.35)";
        g.fillRect(0, (i * h) / 8, w, 3);
        g.fillRect(((i * 97) % w), (i * h) / 8, 3, h / 8);
      }
    }, [3, 3]);
    return { stone, lattice, checker, stripes, wood };
  }, []);
}

/* ---------- people, furniture ---------- */


/* ---------- real models (Kenney, CC0): furniture and Lego-style people ---------- */

const MODELS = "/models/office/";
const S = 1.7; // the furniture kit is small; this brings it to the size of the rooms
const CHARS = "abcdefghijklmnopqr".split("");

/** A piece of furniture, put down by the middle of its base. */
function M({ n, p, r = 0, s = S }: { n: string; p: V3; r?: number; s?: number }) {
  const gltf = useGLTF(`${MODELS}${n}.glb`);
  const { obj, off } = useMemo(() => {
    const o = gltf.scene.clone(true);
    const b = new THREE.Box3().setFromObject(o);
    const c = b.getCenter(new THREE.Vector3());
    return { obj: o, off: [-c.x, -b.min.y, -c.z] as V3 };
  }, [gltf]);
  return (
    <group position={p} rotation={[0, (r * Math.PI) / 180, 0]} scale={s}>
      <group position={off}>
        <primitive object={obj} />
      </group>
    </group>
  );
}

type Pose = "sit" | "walk" | "idle";
const CH = 0.95; // how tall a person is in the scene

/** One of the Lego-style characters, with its own animations (sit, walk, idle). */
function Kid({ letter, pose, ghost, seed }: { letter: string; pose: Pose; ghost?: boolean; seed: number }) {
  const gltf = useGLTF(`${MODELS}character-${letter}.glb`);
  const { obj, mixer, actions } = useMemo(() => {
    const o = SkeletonUtils.clone(gltf.scene);
    if (ghost)
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.isMesh) mesh.material = new THREE.MeshStandardMaterial({ color: "#ffffff", transparent: true, opacity: 0.42, emissive: "#9ec5ff", emissiveIntensity: 0.6 });
      });
    const mx = new THREE.AnimationMixer(o);
    const acts: Record<string, THREE.AnimationAction> = {};
    for (const c of gltf.animations) acts[c.name] = mx.clipAction(c);
    return { obj: o, mixer: mx, actions: acts };
  }, [gltf, ghost]);
  const cur = useRef<string>("");
  useFrame((_, dt) => {
    const want = ghost ? "idle" : pose;
    if (cur.current !== want && actions[want]) {
      const prev = actions[cur.current];
      const next = actions[want].reset().fadeIn(0.25).play();
      next.time = (seed % 7) * 0.2;
      prev?.fadeOut(0.25);
      cur.current = want;
    }
    mixer.update(dt);
  });
  return (
    <group scale={CH}>
      <primitive object={obj} />
    </group>
  );
}

type Seg =
  | { k: "stay"; pose: Pose; dur: number; at: V3; face: number }
  | { k: "walk"; pts: V3[]; len: number; dur: number }
  | { k: "lift"; at: V3; to: number; dur: number };
const SPEED = 1.15; // units per second: a calm walk
const AMENITY_SPOT: Record<AmenityId, [number, number]> = { agua: [0, 2.05], cafe: [0.4, -0.5], cancha: [0.6, 0.9], juegos: [0, 1.3], jardin: [0.1, 0.5], gym: [-0.2, 0.6] };

/** The way from a point of a room to the lane in front of the rooms, around the furniture: sideways to the aisle, then forward. */
const toLane = (x: number, z: number, cx: number): [number, number][] => (Math.abs(z - LANE) < 0.2 ? [[x, z]] : [[x, z], [cx, z], [cx, LANE]]);

/** Where a character goes next: a lounge of its own floor or a shared room upstairs (by the lift). */
type Dest = { floor: number; cx: number; spot: [number, number] };

function walkSeg(pts: [number, number][], y: number): Seg {
  const p3 = pts.map(([x, z]) => [x, y, z] as V3);
  let len = 0;
  for (let i = 1; i < p3.length; i++) len += Math.hypot(p3[i][0] - p3[i - 1][0], p3[i][2] - p3[i - 1][2]);
  return { k: "walk", pts: p3, len, dur: Math.max(0.1, len / SPEED) };
}

/** One round: sits at its desk, goes to a place (its lounge or a shared room, by the lift if it is upstairs), stays a while and comes back. */
function cycle(from: V3, fi: number, cxA: number, dest: Dest, seed: number, c: number): Seg[] {
  const y0 = SLAB;
  const sit = 22 + ((seed * 7 + c * 5) % 14);
  const stay = 10 + ((seed * 3 + c * 7) % 9);
  const up = dest.floor - fi; // floors up
  const lane = toLane(from[0], from[2], cxA); // desk -> lane
  const route: [number, number][] = [...lane];
  let hallOut: [number, number][];
  if (up === 0) {
    hallOut = [[dest.cx, LANE], dest.spot];
  } else {
    hallOut = [[0, LANE], [0, LIFT_Z]];
  }
  const go = walkSeg([...route, ...hallOut], y0);
  const segs: Seg[] = [{ k: "stay", pose: "sit", dur: sit, at: from, face: Math.PI }, go];
  if (up !== 0) {
    segs.push({ k: "lift", at: [0, y0, LIFT_Z], to: up * FH, dur: 2.2 + Math.abs(up) * 0.8 });
    segs.push(walkSeg([[0, LIFT_Z], [0, LANE], [dest.cx, LANE], dest.spot], y0 + up * FH));
  }
  const at: V3 = [dest.spot[0], y0 + up * FH, dest.spot[1]];
  segs.push({ k: "stay", pose: "idle", dur: stay, at, face: Math.PI });
  // and back, the same way
  if (up !== 0) {
    segs.push(walkSeg([dest.spot, [dest.cx, LANE], [0, LANE], [0, LIFT_Z]], y0 + up * FH));
    segs.push({ k: "lift", at: [0, y0 + up * FH, LIFT_Z], to: -up * FH, dur: 2.2 + Math.abs(up) * 0.8 });
    segs.push(walkSeg([[0, LIFT_Z], [0, LANE], [cxA, LANE], ...lane.slice().reverse()], y0));
  } else {
    segs.push(walkSeg([dest.spot, [dest.cx, LANE], [cxA, LANE], ...lane.slice().reverse()], y0));
  }
  return segs;
}

function Walker({ letter, from, fi, cxA, dests, seed }: { letter: string; from: V3; fi: number; cxA: number; dests: Dest[]; seed: number }) {
  const ref = useRef<THREE.Group>(null);
  const cab = useRef<THREE.Group>(null);
  const [pose, setPose] = useState<Pose>("sit");
  const last = useRef<Pose>("sit");
  const st = useRef<{ c: number; t0: number; segs: Seg[]; total: number } | null>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime;
    const make = (c: number, t0: number) => {
      const segs = cycle(from, fi, cxA, dests[(c * 3 + seed) % dests.length], seed, c);
      st.current = { c, t0, segs, total: segs.reduce((n, sg) => n + sg.dur, 0) };
    };
    if (!st.current || st.current.segs.length === 0) make(0, t - ((seed * 11) % 20));
    while (t - st.current!.t0 >= st.current!.total) make(st.current!.c + 1, st.current!.t0 + st.current!.total);
    const cur = st.current!;
    let u = t - cur.t0;
    let seg = cur.segs[0];
    for (const sg of cur.segs) {
      seg = sg;
      if (u < sg.dur) break;
      u -= sg.dur;
    }
    const sm = (k: number) => k * k * (3 - 2 * k);
    let x = from[0], y = from[1], z = from[2], face = Math.PI, now: Pose = "idle";
    if (seg.k === "stay") {
      [x, y, z] = seg.at;
      face = seg.face;
      now = seg.pose;
    } else if (seg.k === "lift") {
      [x, y, z] = seg.at;
      y += seg.to * sm(Math.min(1, u / seg.dur));
      face = Math.PI;
    } else {
      now = "walk";
      let d = (u / seg.dur) * seg.len;
      x = seg.pts[0][0]; y = seg.pts[0][1]; z = seg.pts[0][2];
      for (let i = 1; i < seg.pts.length; i++) {
        const [px, , pz] = seg.pts[i - 1];
        const [qx, , qz] = seg.pts[i];
        const l = Math.hypot(qx - px, qz - pz);
        face = Math.atan2(qx - px, qz - pz);
        if (d <= l || i === seg.pts.length - 1) {
          const k = l ? Math.min(1, d / l) : 1;
          x = px + (qx - px) * k; z = pz + (qz - pz) * k; y = seg.pts[i][1];
          break;
        }
        d -= l;
      }
    }
    g.position.set(x, y, z);
    g.rotation.y = face;
    if (cab.current) {
      cab.current.visible = seg.k === "lift";
      cab.current.rotation.y = -face; // the cabin does not turn with the person
    }
    if (last.current !== now) {
      last.current = now;
      setPose(now);
    }
  });
  return (
    <group ref={ref}>
      <Kid letter={letter} pose={pose} seed={seed} />
      {/* the lift cabin: it only shows while the person rides it */}
      <group ref={cab} visible={false}>
        <Bx p={[0, 0.04, 0]} s={[1.3, 0.08, 1.2]} c="#2b5a3a" />
        <Bx p={[0, 2.05, 0]} s={[1.4, 0.1, 1.3]} c="#d8aa42" />
        {[[-0.62, -0.55], [0.62, -0.55], [-0.62, 0.55], [0.62, 0.55]].map(([a, b], k) => (
          <Bx key={k} p={[a, 1.0, b]} s={[0.06, 2.0, 0.06]} c="#d8aa42" />
        ))}
        <Bx p={[0, 1.0, -0.6]} s={[1.2, 2.0, 0.04]} c="#2b5a3a" />
        <mesh position={[0, 1.0, 0.58]}>
          <boxGeometry args={[1.2, 1.9, 0.03]} />
          <meshStandardMaterial color="#cfeaff" transparent opacity={0.22} />
        </mesh>
        <pointLight position={[0, 1.8, 0.3]} intensity={2.2} distance={3.2} color="#ffd9a0" />
      </group>
    </group>
  );
}

/** A desk with its screen, keyboard and chair. An empty seat shows a see-through figure. */
function Workstation({ x, z }: { x: number; z: number; occupied?: boolean; seed?: number }) {
  return (
    <group position={[x, 0, z]}>
      <M n="desk" p={[0, 0, 0]} />
      <M n="computerScreen" p={[0, 0.8, -0.12]} r={0} />
      <M n="computerKeyboard" p={[0, 0.8, 0.18]} />
      <M n="chairDesk" p={[0, 0, 0.85]} r={180} />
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


/** The app's sign: its logo (or its name) on a dark screen above the window of its workspace. */
function useSignTexture(img: HTMLImageElement | null, name: string) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 292;
    const g = c.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#0b1230";
    g.fillRect(0, 0, 1024, 292);
    if (img && img.width && img.height) {
      const k = Math.min(880 / img.width, 220 / img.height);
      g.drawImage(img, 512 - (img.width * k) / 2, 146 - (img.height * k) / 2, img.width * k, img.height * k);
    } else {
      g.fillStyle = "#ffffff";
      g.font = "700 130px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(name.slice(0, 14), 512, 156, 920);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [img, name]);
  useEffect(() => () => tex?.dispose(), [tex]);
  return tex;
}

/* ---------- the shared areas, as rooms of the top floors ---------- */

type AmenityId = "agua" | "cafe" | ZoneId;
const AMENITY_LABEL = (id: AmenityId) => (id === "agua" ? "Piscina" : id === "cafe" ? "Café" : ZONES[id].label);

/** What goes inside one shared room: the pool, the café, the court, the games, the garden or the gym. */
function Amenity({ kind, t }: { kind: AmenityId; t: Theme }) {
  const white = "#f1f5f9";
  if (kind === "agua")
    return (
      <group>
        <Bx p={[0, 0.1, 0.25]} s={[3.7, 0.2, 3.0]} c={t.poolRim} />
        <Bx p={[0, 0.2, 0.25]} s={[3.3, 0.06, 2.6]} c={t.pool} e={t.pool} ei={0.35} r={0.15} />
        <Bx p={[-1.8, 0.5, 0.25]} s={[0.05, 0.6, 3.0]} c={white} />
        {[-1, 1].map((k) => (
          <Bx key={k} p={[k * 1.2, 0.4, 0.25 + 1.7 * k]} s={[0.1, 0.5, 0.05]} c="#94a3b8" />
        ))}
        <Plant p={[-1.9, 0, 2.0]} s={1.1} />
        <Plant p={[1.9, 0, -1.9]} s={1.1} c="#3f8f4a" />
      </group>
    );
  if (kind === "cafe")
    return (
      <group>
        <Bx p={[0, 0.5, -1.7]} s={[3.4, 1.0, 0.7]} c={t.counter} />
        <Bx p={[0, 1.02, -1.7]} s={[3.5, 0.06, 0.8]} c={white} />
        <Bx p={[0, 2.3, -1.9]} s={[3.6, 0.22, 0.5]} c={t.awning} />
        <M n="kitchenCoffeeMachine" p={[-1.0, 1.05, -1.7]} />
        {[-1.1, 0, 1.1].map((x) => (
          <group key={x} position={[x, 0, -0.9]}>
            <Cyl p={[0, 0.34, 0]} r={0.05} h={0.68} c="#475569" />
            <Cyl p={[0, 0.7, 0]} r={0.22} h={0.1} c={t.awning} />
          </group>
        ))}
        <M n="tableCoffee" p={[0.9, 0, 0.9]} />
        <M n="loungeChair" p={[-0.4, 0, 1.0]} r={90} />
        <Plant p={[1.9, 0, 1.9]} />
      </group>
    );
  if (kind === "cancha")
    return (
      <group>
        <Bx p={[0, 0.04, 0.2]} s={[4.0, 0.08, 4.2]} c="#d9822b" />
        <Bx p={[0, 0.09, 0.2]} s={[3.7, 0.02, 0.05]} c={white} />
        <Bx p={[0, 0.09, 2.2]} s={[3.7, 0.02, 0.05]} c={white} />
        <Bx p={[0, 0.09, -1.8]} s={[3.7, 0.02, 0.05]} c={white} />
        <Bx p={[0, 2.1, -2.3]} s={[1.3, 0.8, 0.06]} c={white} />
        <Bx p={[0, 1.95, -2.2]} s={[0.4, 0.3, 0.02]} c="#ef4444" />
        <mesh position={[0, 1.7, -1.95]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.24, 0.025, 8, 20]} />
          <meshStandardMaterial color="#ef4444" />
        </mesh>
        <Ball p={[0.7, 0.25, 0.8]} r={0.2} c="#f97316" />
      </group>
    );
  if (kind === "juegos")
    return (
      <group>
        <Bx p={[0, 0.04, 0.2]} s={[4.0, 0.08, 4.2]} c="#a78bfa" />
        {[[-0.8, -0.4], [0.8, -0.4], [-0.8, 0.4], [0.8, 0.4]].map(([a, b], k) => (
          <Bx key={k} p={[a, 0.35, b]} s={[0.1, 0.7, 0.1]} c="#475569" />
        ))}
        <Bx p={[0, 0.76, 0]} s={[2.2, 0.08, 1.3]} c="#15803d" />
        <Bx p={[0, 0.9, 0]} s={[0.03, 0.2, 1.4]} c={white} />
        {["#ef4444", "#3b82f6", "#facc15"].map((c, k) => (
          <Ball key={c} p={[-1.5 + k * 1.5, 0.3, 1.7 - (k % 2) * 0.4]} r={0.38} c={c} s={[1, 0.7, 1]} />
        ))}
      </group>
    );
  if (kind === "jardin")
    return (
      <group>
        <Bx p={[0, 0.04, 0.2]} s={[4.0, 0.08, 4.2]} c="#4ade80" />
        <Plant p={[-1.2, 0.05, -1.2]} s={1.7} />
        <Plant p={[1.2, 0.05, -0.6]} s={1.4} c="#3f8f4a" />
        <Plant p={[-0.4, 0.05, 1.3]} s={1.2} />
        <Bx p={[1.2, 0.25, 1.4]} s={[1.3, 0.12, 0.4]} c="#a8743c" />
        <Bx p={[1.2, 0.12, 1.4]} s={[1.1, 0.24, 0.3]} c="#7a4f26" />
      </group>
    );
  return (
    <group>
      <Bx p={[0, 0.04, 0.2]} s={[4.0, 0.08, 4.2]} c="#334155" />
      <Bx p={[-0.9, 0.35, -0.8]} s={[1.8, 0.1, 0.5]} c="#1e293b" />
      <Bx p={[-0.9, 0.2, -0.8]} s={[1.5, 0.4, 0.3]} c="#ef4444" />
      <Cyl p={[0.9, 0.3, -0.8]} r={0.08} h={1.6} c="#94a3b8" />
      {[-0.6, 0.6].map((k) => (
        <Cyl key={k} p={[0.9, 0.12, -0.8 + k]} r={0.3} h={0.1} c="#0f172a" />
      ))}
      <Bx p={[1.2, 0.5, 1.2]} s={[0.9, 0.12, 2.0]} c="#1e293b" />
      <Bx p={[1.2, 1.1, 2.0]} s={[0.9, 1.1, 0.1]} c="#0f172a" />
    </group>
  );
}

function Room({ logoImg, name, x, wall, t, env, workspace, desks, people, lit, i, stripes, wood, night: dusk, kind }: { kind?: AmenityId; logoImg?: HTMLImageElement | null; name?: string; night: boolean; stripes: THREE.Texture; wood: THREE.Texture; x: number; wall: string; t: Theme; env: Env; workspace: boolean; desks: number; people: Assistant[]; lit: boolean; i: number }) {
  const warm = dusk ? (i % 2 ? "#ffb15c" : t.glow ? t.chair : "#ffc98a") : WARM;
  const trim = new THREE.Color(wall).multiplyScalar(0.62).getStyle();
  const shown = Math.min(desks, 4);
  const signTex = useSignTexture(workspace ? (logoImg ?? null) : null, name ?? "");
  return (
    <group position={[x, SLAB, 0]}>
      {/* floor boards, wall, wainscot */}
      <mesh position={[0, 0.02, 0]}>
        <boxGeometry args={[RW, 0.04, D]} />
        <meshStandardMaterial map={wood} color={new THREE.Color(t.desk).lerp(new THREE.Color("#c99a62"), 0.6)} roughness={0.8} />
      </mesh>
      <mesh position={[0, RH / 2, -D / 2 + 0.06]}>
        <boxGeometry args={[RW, RH, 0.12]} />
        <meshStandardMaterial color={wall} map={stripes} roughness={0.9} />
      </mesh>
      {/* the outer side is solid; the inner one stops short of the front: that is the door to the hall */}
      <Bx p={[(x < 0 ? -1 : 1) * (RW / 2 - 0.03), RH / 2, 0]} s={[0.06, RH, D]} c={trim} />
      <Bx p={[(x < 0 ? 1 : -1) * (RW / 2 - 0.03), RH / 2, -D / 2 + DOOR_FROM / 2]} s={[0.06, RH, DOOR_FROM]} c={trim} />
      <Bx p={[0, RH - 0.03, 0]} s={[RW, 0.06, D]} c="#2b2230" />
      <Bx p={[0, 0.55, -D / 2 + 0.14]} s={[RW, 1.1, 0.06]} c={trim} />
      <Bx p={[0, 1.12, -D / 2 + 0.16]} s={[RW, 0.05, 0.08]} c="#e9dfc6" />
      {/* window, curtains, picture */}
      <Bx p={[-0.2, 2.15, -D / 2 + 0.14]} s={[1.3, 1.1, 0.04]} c={dusk ? "#16204f" : "#9fd0f0"} e={dusk ? "#3b4fb0" : "#bfe6ff"} ei={dusk ? 0.8 : 0.5} />
      <Bx p={[-0.2, 2.15, -D / 2 + 0.17]} s={[0.05, 1.1, 0.04]} c="#e9dfc6" />
      <Bx p={[-0.2, 2.15, -D / 2 + 0.17]} s={[1.3, 0.05, 0.04]} c="#e9dfc6" />
      <Bx p={[-1.05, 2.15, -D / 2 + 0.2]} s={[0.28, 1.5, 0.08]} c={t.awning} />
      <Bx p={[0.65, 2.15, -D / 2 + 0.2]} s={[0.28, 1.5, 0.08]} c={t.awning} />
      <Bx p={[1.55, 2.35, -D / 2 + 0.15]} s={[0.6, 0.78, 0.05]} c="#8a6a2b" />
      <Bx p={[1.55, 2.35, -D / 2 + 0.18]} s={[0.5, 0.68, 0.03]} c={t.pool} />
      {workspace && signTex && (
        <group position={[0, 3.22, -D / 2 + 0.16]}>
          <Bx p={[0, 0, 0]} s={[2.9, 0.86, 0.05]} c="#1f2430" />
          <mesh position={[0, 0, 0.03]}>
            <planeGeometry args={[2.78, 0.79]} />
            <meshBasicMaterial map={signTex} toneMapped={false} />
          </mesh>
        </group>
      )}
      <mesh position={[0, RH - 0.7, 0.4]}>
        <coneGeometry args={[0.28, 0.24, 14, 1, true]} />
        <meshStandardMaterial color={warm} emissive={warm} emissiveIntensity={2} side={THREE.DoubleSide} />
      </mesh>
      {kind ? (
        <Amenity kind={kind} t={t} />
      ) : workspace ? (
        <>
          <M n="rugRectangle" p={[0, 0.05, 0.3]} s={S * 2.2} />
          {Array.from({ length: shown }, (_, k) => {
            const col = k % 2;
            const row = Math.floor(k / 2);
            return <Workstation key={k} x={(col ? 1 : -1) * 1.0} z={-1.55 + row * 1.85} occupied={!!people[k]} seed={i * 7 + k} />;
          })}
          <M n="bookcaseClosed" p={[RW / 2 - 0.45, 0, -D / 2 + 0.4]} />
          <M n="lampRoundFloor" p={[-RW / 2 + 0.35, 0, -D / 2 + 0.4]} />
          <M n="pottedPlant" p={[-RW / 2 + 0.4, 0, 1.9]} s={S * 1.3} />
          <M n="coatRack" p={[RW / 2 - 0.35, 0, 0.2]} />
        </>
      ) : (
        <>
          <M n="rugRound" p={[0.1, 0.05, 0.4]} s={S * 1.8} />
          <M n="cabinetTelevision" p={[1.3, 0, -D / 2 + 0.4]} />
          <M n="televisionModern" p={[1.3, 0.62, -D / 2 + 0.4]} />
          <M n="loungeSofa" p={[0.7, 0, 1.4]} r={180} />
          <M n="bear" p={[0.2, 0.5, 1.35]} s={S * 0.8} r={180} />
          <M n="tableCoffee" p={[0.7, 0, 0.5]} />
          <M n="loungeChair" p={[-1.2, 0, 0.5]} r={90} />
          <M n="bookcaseOpen" p={[-RW / 2 + 0.45, 0, -D / 2 + 0.4]} />
          <M n="books" p={[-RW / 2 + 0.45, 1.3, -D / 2 + 0.4]} />
          <M n="lampSquareFloor" p={[RW / 2 - 0.4, 0, -D / 2 + 0.5]} />
          <M n="kitchenCoffeeMachine" p={[-1.5, 0.6, 1.2]} />
          <M n="speaker" p={[RW / 2 - 0.35, 0, 1.0]} />
          <Deco env={env} p={[-1.6, 0, 0.5]} t={t} />
        </>
      )}
      <pointLight position={[0, RH - 0.5, 0.4]} intensity={dusk ? (lit ? 9 : 6) : lit ? 2.5 : 1.2} distance={dusk ? 7 : 8} decay={1.5} color={warm} />
    </group>
  );
}

function useImg(src: string) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!src) return;
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = src;
  }, [src]);
  return src ? img : null;
}

function AmenityFloor({ i, ids, cfg, night, tex }: { i: number; ids: AmenityId[]; cfg: OfficeConfig; night: boolean; tex: ReturnType<typeof useTextures> }) {
  const t = THEME[envOf(cfg, 0)];
  const xA = -(SW / 2 + RW / 2);
  const xB = SW / 2 + RW / 2;
  const wall = t.tower;
  const wall2 = new THREE.Color(t.awning).lerp(new THREE.Color(wall), 0.55).getStyle();
  return (
    <group position={[0, i * FH, 0]}>
      <Bx p={[0, SLAB / 2, 0]} s={[TW, SLAB, D + 0.2]} c="#d8d0bc" />
      <Bx p={[0, SLAB - 0.03, D / 2 + 0.12]} s={[TW + 0.1, 0.06, 0.08]} c="#b8923f" />
      <Room kind={ids[0]} night={night} wood={tex.wood} stripes={tex.stripes} x={xA} wall={wall} t={t} env={envOf(cfg, 0)} workspace={false} desks={0} people={[]} lit i={i} />
      {ids[1] ? (
        <Room kind={ids[1]} night={night} wood={tex.wood} stripes={tex.stripes} x={xB} wall={wall2} t={t} env={envOf(cfg, 0)} workspace={false} desks={0} people={[]} lit i={i + 3} />
      ) : (
        <Bx p={[xB, SLAB + RH / 2, -D / 2 + 0.06]} s={[RW, RH, 0.12]} c={wall2} />
      )}
      {[-(SW / 2), SW / 2].map((x, k) => (
        <Bx key={k} p={[x, SLAB + RH / 2, D / 2 - 0.05]} s={[0.16, RH, 0.2]} c="#e6dfcc" />
      ))}
      <Bx p={[0, SLAB + RH / 2, -D / 2 + 0.3]} s={[SW - 0.1, RH, 0.4]} c="#1b1812" />
      <mesh position={[0, SLAB + RH / 2, -D / 2 + 0.55]}>
        <planeGeometry args={[SW - 0.2, RH]} />
        <meshBasicMaterial map={tex.lattice} transparent toneMapped={false} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (TW / 2 - PW / 2), 0, 0]}>
          <mesh position={[0, FH / 2, 0]}>
            <boxGeometry args={[PW, FH, D + 0.1]} />
            <meshStandardMaterial map={tex.stone} roughness={0.9} />
          </mesh>
        </group>
      ))}
      <Label text="Zonas comunes" sub={ids.map(AMENITY_LABEL).join(" · ")} w={3.6} h={0.36} position={[xA + 0.7, SLAB / 2, D / 2 + 0.17]} on />
    </group>
  );
}

function Floor({ logo, night, i, cfg, list, focus, onPick, tex, amen }: { amen: AmenityId[][]; logo: string; night: boolean; i: number; cfg: OfficeConfig; list: Assistant[]; focus: number; onPick: (f: number) => void; tex: ReturnType<typeof useTextures> }) {
  const [hover, setHover] = useState(false);
  const f = cfg.floors[i];
  const logoImg = useImg(logo);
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
      <Room logoImg={logoImg} name={f.name} night={night} wood={tex.wood} stripes={tex.stripes} x={xA} wall={wall} t={t} env={env} workspace desks={desks} people={people} lit={lit} i={i} />
      <Room night={night} wood={tex.wood} stripes={tex.stripes} x={xB} wall={wall2} t={t} env={env} workspace={false} desks={desks} people={[]} lit={lit} i={i + 3} />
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
      {/* one resident per office, not the assistants: it works at its desk, rests in its lounge and rides the lift to the shared rooms */}
      {(() => {
        const from: V3 = [xA - 1.05, SLAB, -0.68];
        const dests: Dest[] = [
          { floor: i, cx: xB, spot: [xB - 0.2, 1.0] },
          { floor: i, cx: xB, spot: [xB + 0.9, 1.9] },
          ...amen.flatMap((ids, fk) => ids.map((id, sd): Dest => ({ floor: cfg.floors.length + fk, cx: sd ? xB : xA, spot: [(sd ? xB : xA) + AMENITY_SPOT[id][0], AMENITY_SPOT[id][1]] }))),
        ];
        return <Walker letter={CHARS[(i * 5 + 3) % CHARS.length]} from={from} fi={i} cxA={xA} dests={dests} seed={i * 5} />;
      })()}
      <Label img={logoImg} text={f.name} sub={`${people.length}/${desks}`} w={3.2} h={0.36} position={[xA + 0.5, SLAB / 2, D / 2 + 0.17]} on={lit} />
    </group>
  );
}

/* ---------- lift, roof, street ---------- */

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

type Props = { cfg: OfficeConfig; list: Assistant[]; companyName: string; focus: number; onPick: (floor: number) => void; dark: boolean; night: boolean; logos: string[] };

/** Drag to move around (up and down when zoomed in), right button or Shift+drag to turn, two buttons turn it 45°, wheel to zoom towards the pointer. The view stays on the building. */
function Controls({ mid, top, dist, onSpin }: { mid: number; top: number; dist: number; onSpin: (fn: ((deg: number) => void) | null) => void }) {
  const ref = useRef<OrbitControlsImpl>(null);
  const anim = useRef(0);
  // turn the camera around the building by `deg` degrees, eased over a third of a second (any number of full turns)
  useEffect(() => {
    onSpin((deg: number) => {
    const c = ref.current;
    if (!c) return;
    cancelAnimationFrame(anim.current);
    const total = (deg * Math.PI) / 180;
    const t0 = performance.now();
    let done = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 380);
      const e = 1 - Math.pow(1 - k, 3);
      const d = total * e - done;
      done += d;
      const off = c.object.position.clone().sub(c.target);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), d);
      c.object.position.copy(c.target).add(off);
      c.update();
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
    });
    const pending = anim;
    return () => {
      onSpin(null);
      cancelAnimationFrame(pending.current);
    };
  }, [onSpin]);
  const clamp = () => {
    const c = ref.current;
    if (!c) return;
    const t = c.target;
    const ty = Math.min(top + 1, Math.max(0.5, t.y));
    const tx = Math.min(TW / 2, Math.max(-TW / 2, t.x));
    const d = new THREE.Vector3(tx - t.x, ty - t.y, 0);
    if (d.lengthSq() > 0) {
      t.add(d);
      c.object.position.add(d);
    }
  };
  return (
    <OrbitControls
      ref={ref}
      target={[0, mid, 0]}
      enablePan
      screenSpacePanning
      zoomToCursor
      onChange={clamp}
      mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }}
      touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }}
      minDistance={7}
      maxDistance={dist * 1.8}
      minPolarAngle={0.6}
      maxPolarAngle={1.55}
    />
  );
}

export default function BuildingScene({ cfg, list, companyName, focus, onPick, night, logos }: Props) {
  const tex = useTextures();
  const [spinFn, setSpinFn] = useState<((deg: number) => void) | null>(null);
  const setSpin = useCallback((f: ((deg: number) => void) | null) => setSpinFn(() => f), []);
  const amen: AmenityId[][] = [];
  const ids: AmenityId[] = ["agua", "cafe", ...(cfg.commons ?? [])];
  for (let k = 0; k < ids.length; k += 2) amen.push(ids.slice(k, k + 2));
  const n = cfg.floors.length + amen.length;
  const top = n * FH;
  const mid = top / 2 + 1;
  const dist = Math.max(19, (top + 7) / 0.52);
  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
    <div className="bturn" role="group" aria-label="Girar el edificio">
      <button className="bturn__btn" onClick={() => spinFn?.(45)} aria-label="Girar a la izquierda" data-tip="Girar a la izquierda" data-tip-pos="top">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>
      </button>
      <span className="bturn__hint">Gira · Mayús + arrastrar</span>
      <button className="bturn__btn" onClick={() => spinFn?.(-45)} aria-label="Girar a la derecha" data-tip="Girar a la derecha" data-tip-pos="top">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 4v5h-5" /></svg>
      </button>
    </div>
    <Canvas camera={{ position: [dist * 0.22, mid + 0.5, dist], fov: 34 }} gl={{ antialias: true, alpha: true }} style={{ touchAction: "none" }}>
      {night ? (
        <>
          <ambientLight intensity={0.5} color="#7f8cff" />
          <directionalLight position={[-8, 16, 18]} intensity={0.7} color="#aab6ff" />
          <directionalLight position={[10, 12, -20]} intensity={0.55} color="#8f9cff" />
          <directionalLight position={[-24, 10, -4]} intensity={0.35} color="#8f9cff" />
          <Stars radius={70} depth={40} count={1500} factor={4} fade speed={0.4} />
        </>
      ) : (
        <>
          <ambientLight intensity={0.55} color="#ffffff" />
          <directionalLight position={[10, 22, 18]} intensity={1.1} color="#fff1d6" />
          <directionalLight position={[-10, 14, -20]} intensity={0.5} color="#e6efff" />
          <hemisphereLight args={["#bfe3ff", "#c9b99a", 0.35]} />
        </>
      )}
      {!night && [[-0.9, 0.5, 0], [0.5, 0.75, 1], [1.5, 0.45, 0]].map(([x, , s], k) => (
        <group key={k} position={[dist * (x as number) * 0.9, top * 0.8 + 4 + (k % 2) * 4, -34 - k * 4]} scale={1 + (s as number)}>
          <Ball p={[0, 0, 0]} r={2.2} c="#fff" s={[1.6, 0.8, 0.8]} />
          <Ball p={[1.8, -0.2, 0]} r={1.6} c="#fff" s={[1.5, 0.8, 0.8]} />
          <Ball p={[-1.8, -0.3, 0]} r={1.5} c="#fff" s={[1.4, 0.7, 0.8]} />
        </group>
      ))}
      <mesh position={[-dist * 0.7, top * 0.9 + 8, -45]}>
        <sphereGeometry args={[2.4, 24, 18]} />
        <meshBasicMaterial color={night ? "#fff6dc" : "#fff4b8"} toneMapped={false} />
      </mesh>
      <Controls mid={mid} top={top} dist={dist} onSpin={setSpin} />
      <Street tex={tex} />
      {cfg.floors.map((_, i) => (
        <Floor key={i} amen={amen} logo={logos[i] ?? ""} i={i} cfg={cfg} list={list} focus={focus} onPick={onPick} tex={tex} night={night} />
      ))}
      {amen.map((ids2, k) => (
        <AmenityFloor key={`am${k}`} i={cfg.floors.length + k} ids={ids2} cfg={cfg} night={night} tex={tex} />
      ))}
      <Roof y={top} name={companyName} />
    </Canvas>
    </div>
  );
}
