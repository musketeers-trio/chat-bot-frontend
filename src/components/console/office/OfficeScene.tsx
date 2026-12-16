"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrthographicCamera } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { areaInfo, envOf, seatKey, type Assistant, type Env } from "@/lib/assistants";
import { B, Ba, Cam, Cy, Studs, To, type Live } from "./bricks";
import { PERSON, SEAT, SINK, blocked, deskAt, findPath, obstacles, slide, type FloorPlan, type Layout, type Place, type Rect, type Spot } from "./layout";
import { ArmsSit, ArmsStand, Cup, Face, LegsSit, LegsStand, Scarf, Torso, sleeveOf, turnTo, useBadge } from "./Minifig";
import { Floor, Plaza, Tower } from "./Scenery";
import { THEME, type Theme } from "./themes";
import type { Look } from "@/lib/assistants";

/**
 * The office as a set of bricks, seen from above at an angle. Each floor is a studded plate with areas of
 * desks and a lounge (pool and café) at the front. Assistants are built from blocks: one with an open order
 * sits at its desk; one with nothing to do walks on its own to the pool or the café. You are "Tú", a block
 * person you walk with the keyboard or by double-clicking the floor. Everything is simple shapes: nothing to download.
 */

const CY = 0.9;

/** What the buttons ask the scene to do. Each change of `n` is one command. */
export type SceneCmd = { n: number; kind: "turnL" | "turnR" | "in" | "out" | "fit" | "me" | "goto" | "walk"; id?: string };

/** Where "Tú" wants to go: the keys held, a request to walk somewhere, and the path planned for it. */
class Nav {
  keys = new Set<string>();
  route: Spot[] = [];
  private want: { floor: number; x: number; z: number } | null = null;
  go(floor: number, x: number, z: number) {
    this.want = { floor, x, z };
  }
  /** Plans the way round the desks when a walk was asked for on this floor. Returns true when it did. */
  plan(floor: number, p: FloorPlan, rects: Rect[], from: Spot): boolean {
    const w = this.want;
    if (!w || w.floor !== floor) return false;
    this.want = null;
    this.route = findPath(p, rects, from, { x: w.x, z: w.z });
    return true;
  }
  stop() {
    this.route = [];
  }
}

/** Where "Tú" is on each floor, which way you face, and who you are next to. */
class Walker {
  private spots = new Map<number, Spot>();
  rot = 0;
  near: string | null = null;
  at(floor: number, p: FloorPlan, rects: Rect[], spawn: Spot): Spot {
    let me = this.spots.get(floor);
    if (!me || blocked(p, rects, me.x, me.z)) {
      me = { ...spawn };
      this.spots.set(floor, me);
    }
    return me;
  }
  move(floor: number, p: FloorPlan, rects: Rect[], dx: number, dz: number): boolean {
    const me = this.spots.get(floor);
    if (!me) return false;
    const to = slide(p, rects, me.x, me.z, dx, dz);
    const moved = Math.hypot(to.x - me.x, to.z - me.z) > 1e-4;
    this.spots.set(floor, to);
    return moved;
  }
  /** Remembers who you are next to; true when it changed */
  see(id: string | null) {
    if (id === this.near) return false;
    this.near = id;
    return true;
  }
  face(a: number, step: number) {
    this.rot = turnTo(this.rot, a, step);
  }
}

/** Counts commands already handled, and the view already fitted. */
class Seen {
  n: number;
  key: string;
  constructor(n: number, key: string) {
    this.n = n;
    this.key = key;
  }
  cmd(n: number) {
    if (this.n === n) return false;
    this.n = n;
    return true;
  }
  view(key: string) {
    if (this.key === key) return false;
    this.key = key;
    return true;
  }
}

class Scale {
  v = 40;
  set(v: number) {
    this.v = v;
  }
}

function Rig({ lay, cam, reduced, cmd, live, px }: { lay: Layout; cam: MutableRefObject<Cam>; reduced: boolean; cmd: SceneCmd; live: MutableRefObject<Live>; px: MutableRefObject<Scale> }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const rho = Math.hypot(lay.bounds.w, lay.bounds.d) / 2;
  const seen = useRef(new Seen(cmd.n, `${lay.focus}|${lay.view.mode}`));

  // The buttons.
  useEffect(() => {
    if (!seen.current.cmd(cmd.n)) return;
    const c = cam.current;
    if (cmd.kind === "turnL") c.turnBy(-Math.PI / 2);
    else if (cmd.kind === "turnR") c.turnBy(Math.PI / 2);
    else if (cmd.kind === "in") c.zoomBy(1.4);
    else if (cmd.kind === "out") c.zoomBy(1 / 1.4);
    else if (cmd.kind === "fit") c.fit(lay.bounds.cx, lay.bounds.cz);
    else if (cmd.kind === "me") c.chase(); else if (cmd.kind === "goto" || cmd.kind === "walk") {
      const p = cmd.id ? live.current.get(cmd.id) : undefined;
      if (p) {
        c.look(p[0], p[2], Math.max(c.zg, 1.8));
        c.chase(cmd.kind === "walk");
      }
    }
    invalidate();
  }, [cmd, cam, lay, live, invalidate]);

  // Another floor or "all floors": show it whole.
  useEffect(() => {
    if (!seen.current.view(`${lay.focus}|${lay.view.mode}`)) return;
    cam.current.fit(lay.bounds.cx, lay.bounds.cz);
    invalidate();
  }, [lay, cam, invalidate]);

  // Mouse and touch: drag turns the scene all the way round (360°), right-drag or Shift-drag moves it, the wheel and a pinch zoom.
  useEffect(() => {
    const el = gl.domElement;
    const c = cam.current;
    const pts = new Map<number, { x: number; y: number }>();
    let mode: "pan" | "turn" = "pan";
    let sx = 0;
    let sy = 0;
    let pinch = 0;
    let twist = 0;
    const panBy = (dx: number, dy: number) => {
      const z = px.current.v || 40;
      const cp = Math.cos(c.polar);
      const rx = Math.cos(c.az);
      const rz = -Math.sin(c.az);
      const fx = -Math.sin(c.az);
      const fz = -Math.cos(c.az);
      c.drag((-rx * dx) / z + (fx * dy) / (z * cp), (-rz * dx) / z + (fz * dy) / (z * cp));
    };
    const two = () => {
      const [a, b] = [...pts.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), t: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      if (pts.size === 2) {
        const before = two();
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const now = two();
        c.moved = true;
        if (pinch > 0) c.zoomBy(now.d / pinch);
        c.spin(-(now.t - twist));
        panBy(now.x - before.x, now.y - before.y);
        pinch = now.d;
        twist = now.t;
        invalidate();
        return;
      }
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 5) c.moved = true;
      if (c.moved) {
        const dx = e.clientX - p.x;
        const dy = e.clientY - p.y;
        if (mode === "turn") {
          c.spin(-dx * 0.008);
          c.polar = Math.min(1.25, Math.max(0.5, c.polar - dy * 0.004));
        } else panBy(dx, dy);
        invalidate();
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
      if (!pts.size) {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      }
    };
    const start = (e: PointerEvent) => {
      if (!pts.size) {
        c.moved = false;
        sx = e.clientX;
        sy = e.clientY;
        mode = e.button === 2 || e.button === 1 || e.shiftKey || e.altKey ? "turn" : "pan";
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", up);
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const t = two();
        pinch = t.d;
        twist = t.t;
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      // Pinch on a trackpad (or Ctrl + wheel) zooms; two fingers sliding on a trackpad move the scene; a mouse wheel zooms.
      const trackpad = !e.ctrlKey && (e.deltaX !== 0 || !Number.isInteger(e.deltaY));
      if (trackpad) {
        panBy(-e.deltaX, -e.deltaY);
      } else {
        c.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
      }
      invalidate();
    };
    const menu = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", start);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", menu);
    return () => {
      el.removeEventListener("pointerdown", start);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", menu);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [gl, cam, px, invalidate]);

  useFrame(({ camera, size }, dt) => {
    const c = cam.current;
    c.ease(dt, reduced);
    const sp = Math.sin(c.polar);
    const cp = Math.cos(c.polar);
    camera.position.set(c.x + 45 * sp * Math.sin(c.az), CY + 45 * cp, c.z + 45 * sp * Math.cos(c.az));
    camera.lookAt(c.x, CY, c.z);
    const oc = camera as THREE.OrthographicCamera;
    const fit = Math.min(size.width / (2 * rho * 1.06), size.height / (2 * rho * cp + 3.6 * sp + 1.2));
    const zoom = fit * c.zoom;
    px.current.set(zoom);
    if (Math.abs(oc.zoom - zoom) > 0.01) {
      oc.zoom = zoom;
      oc.updateProjectionMatrix();
    }
  });
  return <OrthographicCamera makeDefault near={-120} far={260} />;
}

/* ---------- desks and people ---------- */

/** A desk with its chair. The monitor's back takes the color of whoever sits there; a free desk is dark. */
function Desk({ x, z, tint, t }: { x: number; z: number; tint: string | null; t: Theme }) {
  return (
    <group position={[x, 0, z]}>
      <B p={[0, 0.74, 0]} s={[1.4, 0.08, 0.75]} c={t.desk} />
      <Studs x0={-0.56} x1={0.56} z0={-0.22} z1={0.22} y={0.815} pitch={0.28} r={0.07} color={t.desk} />
      {[-0.62, 0.62].map((lx) => (
        <B key={lx} p={[lx, 0.35, 0]} s={[0.1, 0.7, 0.65]} c={t.leg} />
      ))}
      <B p={[0, 0.88, 0.05]} s={[0.14, 0.16, 0.1]} c={t.leg} />
      <B p={[0, 1.2, 0.05]} s={[0.74, 0.46, 0.06]} c={tint ?? "#20232b"} glow={!!tint} />
      <group position={[0, 0, -SEAT]} rotation={[0, Math.PI / 4, 0]}>
        <B p={[0, 0.55, 0]} s={[0.56, 0.1, 0.56]} c={t.chair} />
        <B p={[0, 0.98, -0.26]} s={[0.56, 0.7, 0.08]} c={t.chair} />
        <B p={[0, 0.25, 0]} s={[0.1, 0.5, 0.1]} c="#59616f" />
        <B p={[0, 0.03, 0]} s={[0.5, 0.06, 0.1]} c="#59616f" />
        <B p={[0, 0.03, 0]} s={[0.1, 0.06, 0.5]} c="#59616f" />
      </group>
    </group>
  );
}

/** Seconds a new hire stays at its desk before it goes to the common areas */
const WELCOME = 6;
/** Seconds in the favourite common area, and in the other one, before changing (a little different for each person) */
const STAY_FAVOURITE = [70, 120];
const STAY_OTHER = [25, 55];

const hash = (s: string) => {
  let h = 7;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
};

/** The way from a desk to a common area: out of the office, along the street, to the plaza. Areas that are not on the last row go round by the corridor. */
const outPoints = (pl: Place, to: Spot): Spot[] => [
  { x: pl.gapX, z: pl.seat.z },
  { x: pl.gapX, z: pl.laneZ },
  ...(pl.direct ? [] : [{ x: pl.corrX, z: pl.laneZ }, { x: pl.corrX, z: pl.loungeLane }]),
  ...pl.exit,
  { x: to.x, z: pl.plazaTop + 0.3 },
];
const wayOut = (pl: Place, to: Spot): Spot[] => [...outPoints(pl, to), to];
const wayBack = (pl: Place, from: Spot): Spot[] => [...outPoints(pl, from).reverse(), pl.seat];

function Person({ a, place, busy, waiting, initial, selected, fresh, reduced, accent, cam, live, onSelect }: { a: Assistant; place: Place; busy: boolean; waiting: boolean; initial: string; selected: boolean; fresh: boolean; reduced: boolean; accent: string; cam: MutableRefObject<Cam>; live: MutableRefObject<Live>; onSelect: (id: string) => void }) {
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const legsSit = useRef<THREE.Group>(null);
  const legsStand = useRef<THREE.Group>(null);
  const armsSit = useRef<THREE.Group>(null);
  const armsStand = useRef<THREE.Group>(null);
  const wave = useRef<THREE.Group>(null);
  const cup = useRef<THREE.Group>(null);
  const pivot = useRef<THREE.Group>(null);
  const ball = useRef<THREE.Group>(null);
  const float = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const mark = useRef<THREE.Group>(null);
  const pose = useRef<{ x: number; y: number; z: number; rot: number } | null>(null);
  const route = useRef<Spot[]>([]);
  const mind = useRef({ key: "", sig: "", zone: a.rest as string, switchAt: 0, born: -1, spawn: -1, round: 0 });
  const [hover, setHover] = useState(false);
  const badge = useBadge(initial, a.look.shirt);
  const L = a.look;

  // Changing its favourite place sends it there next.
  useEffect(() => {
    mind.current.zone = a.rest;
    mind.current.switchAt = 0;
  }, [a.rest]);

  useEffect(() => {
    const map = live.current;
    return () => {
      document.body.style.cursor = "";
      map.delete(a.id);
      map.delete(`${a.id}:alert`);
    };
  }, [live, a.id]);

  useFrame((state, dt) => {
    const g = root.current;
    if (!g) return;
    const t = state.clock.elapsedTime;
    const m = mind.current;
    const step = Math.min(dt, 0.05);
    if (m.spawn < 0) m.spawn = t;

    // What it wants: work while it has an open order (and a few seconds after being hired); otherwise be in a common area.
    const working = (busy && a.active) || (fresh && t - m.spawn < WELCOME);
    if (!place.zones.includes(m.zone)) m.zone = place.zones.includes(a.rest) ? a.rest : "cafe";
    if (!working && m.switchAt === 0) {
      const h = hash(a.id + m.round);
      const [lo, hi] = m.zone === a.rest ? STAY_FAVOURITE : STAY_OTHER;
      m.switchAt = t + lo + (h % (hi - lo));
    }
    if (!working && t > m.switchAt && route.current.length === 0) {
      // Next place: the favourite every other time, otherwise one it is not in now.
      const others = place.zones.filter((z) => z !== m.zone);
      const fav = place.zones.includes(a.rest) && m.zone !== a.rest && m.round % 2 === 0;
      m.zone = fav ? a.rest : others[hash(a.id + m.round) % Math.max(1, others.length)] ?? m.zone;
      m.round++;
      m.switchAt = 0;
    }
    const spot = working ? place.seat : place.spots[m.zone];
    const key = working ? "work" : m.zone;

    if (!pose.current) pose.current = { x: spot.x, y: 0, z: spot.z, rot: Math.PI / 4 };
    const p = pose.current;
    if (m.sig !== place.sig || m.key === "" || reduced) {
      // First frame, or it moved to another desk or the view changed: appear there instead of walking across the building.
      p.x = spot.x;
      p.z = spot.z;
      route.current = [];
      m.key = key;
      m.sig = place.sig;
    } else if (m.key !== key) {
      route.current = m.key === "work" ? wayOut(place, spot) : working ? wayBack(place, place.spots[m.key] ?? spot) : [spot];
      m.key = key;
    }

    let moving = false;
    const wp = route.current[0];
    const tx = wp ? wp.x : spot.x;
    const tz = wp ? wp.z : spot.z;
    const dx = tx - p.x;
    const dz = tz - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.03) {
      const s = Math.min(dist, 2.6 * step);
      p.x += (dx / dist) * s;
      p.z += (dz / dist) * s;
      p.rot = turnTo(p.rot, Math.atan2(dx, dz), step * 12);
      moving = true;
    } else {
      if (wp) {
        route.current.shift();
        moving = route.current.length > 0;
      }
      p.rot = turnTo(p.rot, Math.PI / 4, step * 8);
    }

    const pl = place.pool;
    const swim = p.x > pl.x0 && p.x < pl.x1 && p.z > pl.z0 && p.z < pl.z1;
    p.y += ((swim ? SINK : 0) - p.y) * Math.min(1, step * 8);
    const sitting = working && !moving && Math.hypot(place.seat.x - p.x, place.seat.z - p.z) < 0.05;

    if (legsSit.current) legsSit.current.visible = sitting;
    if (armsSit.current) {
      armsSit.current.visible = sitting && !waiting;
      // Typing: the hands go up and down a little, out of step with each other.
      armsSit.current.rotation.x = sitting && !reduced ? Math.sin(t * 13 + p.x) * 0.06 : 0;
    }
    if (legsStand.current) legsStand.current.visible = !sitting && !swim;
    if (armsStand.current) armsStand.current.visible = !sitting && !waiting;
    if (wave.current) {
      wave.current.visible = waiting;
      // Hand up, waving side to side.
      wave.current.rotation.z = reduced ? 0 : Math.sin(t * 7) * 0.28;
    }
    if (cup.current) cup.current.visible = !working && m.zone === "cafe";
    if (float.current) float.current.visible = swim;
    if (ring.current) ring.current.position.y = swim ? 0.62 : 0.03;

    const bob = reduced ? 0 : moving ? Math.abs(Math.sin(t * 12)) * 0.05 : swim ? Math.sin(t * 1.8 + p.x) * 0.04 : 0;
    // In a common area it does what the place is for: swims, plays ball, lifts, plays table games, strolls the garden, sips coffee.
    const act = !working && !moving && !reduced && !sitting && m.key === m.zone ? m.zone : "";
    const ph = (hash(a.id) % 100) / 10;
    let ox = 0;
    let oz = 0;
    let hop = 0;
    let face = p.rot;
    let lean = 0;
    let arms = 0;
    if (act === "agua") {
      ox = Math.sin(t * 0.5 + ph) * 0.6;
      oz = Math.cos(t * 0.4 + ph) * 0.35;
      face = Math.atan2(Math.cos(t * 0.5 + ph) * 0.3, -Math.sin(t * 0.4 + ph) * 0.14);
      arms = -1.35 + Math.sin(t * 5 + ph) * 0.6;
    } else if (act === "cancha") {
      ox = Math.sin(t * 0.9 + ph) * 1.0;
      oz = Math.cos(t * 0.7 + ph) * 0.7;
      face = Math.atan2(Math.cos(t * 0.9 + ph) * 0.9, -Math.sin(t * 0.7 + ph) * 0.49);
      hop = Math.abs(Math.sin(t * 4 + ph)) * 0.2;
      arms = -0.9 + Math.sin(t * 8 + ph) * 0.5;
    } else if (act === "gym") {
      hop = -Math.abs(Math.sin(t * 3 + ph)) * 0.08;
      arms = -2.7 + Math.sin(t * 3 + ph) * 0.45;
    } else if (act === "juegos") {
      lean = Math.sin(t * 2.2 + ph) * 0.12;
      arms = -0.9 + Math.sin(t * 6 + ph) * 0.25;
    } else if (act === "jardin") {
      ox = Math.sin(t * 0.35 + ph) * 0.9;
      oz = Math.cos(t * 0.35 + ph) * 0.9;
      face = Math.atan2(Math.cos(t * 0.35 + ph), -Math.sin(t * 0.35 + ph));
      hop = Math.abs(Math.sin(t * 5 + ph)) * 0.04;
    } else if (act === "cafe") {
      arms = -0.5 - Math.max(0, Math.sin(t * 0.9 + ph)) * 0.9;
    }
    if (pivot.current) pivot.current.rotation.x += (arms - pivot.current.rotation.x) * Math.min(1, step * 10);
    if (ball.current) {
      ball.current.visible = act === "cancha";
      ball.current.position.y = 0.15 + Math.abs(Math.sin(t * 8 + ph)) * 0.5;
    }

    g.visible = true;
    g.position.set(p.x + ox, p.y + bob + hop, p.z + oz);
    g.rotation.set(0, act ? face : p.rot, act ? lean : !sitting && !moving && !reduced ? Math.sin(t * 1.4 + p.x) * 0.03 : 0);
    if (mark.current) mark.current.position.y = 1.72 + (reduced ? 0 : Math.abs(Math.sin(t * 3)) * 0.12);

    let k = 1;
    if (fresh && !reduced) {
      if (m.born < 0) m.born = t;
      const u = Math.min(1, (t - m.born) / 0.6);
      const s2 = 1.70158;
      k = 1 + (s2 + 1) * Math.pow(u - 1, 3) + s2 * Math.pow(u - 1, 2); // easeOutBack
    }
    g.scale.setScalar(THREE.MathUtils.lerp(g.scale.x, PERSON * (hover ? 1.06 : 1) * k, reduced ? 1 : 0.2));
    if (head.current) head.current.position.y = reduced || moving ? 0 : Math.sin(t * 1.5 + p.x * 2) * 0.012;
    live.current.set(a.id, [p.x, p.y + 2.25 + bob, p.z]);
    if (waiting) live.current.set(`${a.id}:alert`, [p.x + 0.9, p.y + 3.1 + bob, p.z]);
    else live.current.delete(`${a.id}:alert`);
  });

  return (
    <group
      ref={root}
      visible={false}
      scale={PERSON}
      onClick={(e) => {
        e.stopPropagation();
        if (cam.current.moved) return;
        onSelect(a.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = "";
      }}
    >
      {(selected || waiting) && (
        <mesh ref={ring} position={[0, 0.03, 0.05]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.55, 0.62, 48]} />
          <meshBasicMaterial color={selected ? accent : "#ef4444"} />
        </mesh>
      )}
      {waiting && (
        <group ref={mark} position={[0, 1.72, 0]}>
          <B p={[0, 0.14, 0]} s={[0.1, 0.28, 0.1]} c="#ef4444" glow cast={false} />
          <B p={[0, -0.08, 0]} s={[0.1, 0.1, 0.1]} c="#ef4444" glow cast={false} />
        </group>
      )}
      <group ref={float} visible={false}>
        <To p={[0, 0.6, 0]} r={0.36} t={0.08} c="#ff6b6b" rot={[Math.PI / 2, 0, 0]} />
      </group>

      <group ref={legsSit}>
        <LegsSit pants={L.pants} />
      </group>
      <group ref={legsStand} visible={false}>
        <LegsStand pants={L.pants} />
      </group>

      <Torso L={L} badge={badge} />

      <group ref={armsSit}>
        <ArmsSit L={L} />
      </group>
      <group ref={pivot} position={[0, 0.95, 0]}>
        <group ref={armsStand} position={[0, -0.95, 0]} visible={false}>
          <ArmsStand L={L} />
          <group ref={cup} visible={false}>
            <Cup />
          </group>
        </group>
      </group>
      <group ref={ball} position={[0.3, 0.2, 0.4]} visible={false}>
        <Ba p={[0, 0, 0]} r={0.13} c="#e8731a" />
      </group>

      {/* "I need you": one arm goes up and waves; the other rests */}
      <group visible={waiting}>
        <B p={[-0.265, 0.78, 0]} s={[0.11, 0.38, 0.11]} c={sleeveOf(L)} />
        <Cy p={[-0.265, 0.55, 0.01]} r={0.05} h={0.1} c={L.skin} seg={12} rough={0.5} />
      </group>
      <group ref={wave} position={[0.265, 0.95, 0]} visible={false}>
        <B p={[0.03, 0.2, 0]} s={[0.11, 0.42, 0.11]} c={sleeveOf(L)} />
        <Cy p={[0.03, 0.47, 0]} r={0.065} h={0.12} c={L.skin} seg={12} rough={0.5} />
      </group>

      {L.scarf && <Scarf />}
      <group ref={head}>
        <Face L={L} />
      </group>
    </group>
  );
}

/** "Tú": the person looking at the office, walking around it. Keys move you, a double-click sends you somewhere, Enter talks to whoever is close. */
function Player({ lay, look, cam, live, keysOn, nav, onNear, noticeIds, reduced }: { lay: Layout; look: Look; cam: MutableRefObject<Cam>; live: MutableRefObject<Live>; keysOn: boolean; nav: Nav; onNear: (id: string | null) => void; noticeIds: Set<string>; reduced: boolean }) {
  const root = useRef<THREE.Group>(null);
  const legs = useRef<THREE.Group>(null);
  const [w] = useState(() => new Walker());
  const floor = lay.focus;
  const plan = lay.plans[floor];
  const rects = useMemo(() => obstacles(plan), [plan]);
  const badge = useBadge("T", look.shirt);
  const spawn = useMemo<Spot>(() => ({ x: 0.9, z: plan.zf - 0.7 }), [plan]);

  useEffect(() => {
    const keys = nav.keys;
    const KEYS = ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"];
    const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog']");
    const down = (e: KeyboardEvent) => {
      if (!keysOn || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const k = e.key.toLowerCase();
      if (!KEYS.includes(k)) return;
      e.preventDefault();
      keys.add(k);
      nav.stop();
      cam.current.chase(false);
    };
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const clear = () => keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      keys.clear();
    };
  }, [keysOn, nav, cam]);

  useFrame((state, dt) => {
    const g = root.current;
    if (!g) return;
    const n = nav;
    const t = state.clock.elapsedTime;
    const step = Math.min(dt, 0.05);
    const o = lay.origin(floor);
    const me = w.at(floor, plan, rects, spawn);

    // A double-click or "Ir": plan the way round the desks.
    if (n.plan(floor, plan, rects, me)) cam.current.chase(false);

    const k = n.keys;
    const ix = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0);
    const iz = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
    let moving = false;
    let dx = 0;
    let dz = 0;
    const az = cam.current.az;
    if (ix || iz) {
      // "Up" is away from the camera, whichever way the scene is turned.
      dx = -Math.sin(az) * iz + Math.cos(az) * ix;
      dz = -Math.cos(az) * iz - Math.sin(az) * ix;
      const len = Math.hypot(dx, dz) || 1;
      dx = (dx / len) * 3.6 * step;
      dz = (dz / len) * 3.6 * step;
    } else if (n.route.length) {
      const wp = n.route[0];
      const d = Math.hypot(wp.x - me.x, wp.z - me.z);
      if (d < 0.08) n.route.shift();
      else {
        dx = ((wp.x - me.x) / d) * Math.min(d, 4.4 * step);
        dz = ((wp.z - me.z) / d) * Math.min(d, 4.4 * step);
      }
    }
    if (dx || dz) {
      moving = w.move(floor, plan, rects, dx, dz);
      if (!moving) n.stop();
      else w.face(Math.atan2(dx, dz), step * 14);
    }
    const at = w.at(floor, plan, rects, spawn);

    const pl = plan.ext?.pool ?? { x0: 0, x1: 0, z0: 0, z1: 0 };
    const wx = o.x + at.x;
    const wz = o.z + at.z;
    const swim = wx > pl.x0 && wx < pl.x1 && wz > pl.z0 && wz < pl.z1;
    const y = swim ? SINK : 0;
    const bob = reduced ? 0 : moving ? Math.abs(Math.sin(t * 12)) * 0.05 : 0;
    g.visible = true;
    g.position.set(wx, y + bob, wz);
    g.rotation.set(0, w.rot, 0);
    g.scale.setScalar(PERSON);
    if (legs.current) legs.current.visible = !swim;
    live.current.set("me", [wx, y + 2.25 + bob, wz]);
    if (cam.current.follow && (moving || n.route.length)) cam.current.look(wx, wz);

    // Who is close enough to talk to: someone with something to say counts as closer.
    let best: string | null = null;
    let bd = 2.5;
    for (const [id, pos] of live.current) {
      if (id === "me" || id.endsWith(":alert")) continue;
      const d = Math.hypot(pos[0] - wx, pos[2] - wz) * (noticeIds.has(id) ? 0.55 : 1);
      if (d < bd) {
        bd = d;
        best = id;
      }
    }
    if (w.see(best)) onNear(best);
  });

  return (
    <group ref={root} visible={false} scale={PERSON}>
      <mesh position={[0, 0.03, 0.05]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.38, 0.45, 40]} />
        <meshBasicMaterial color="#facc15" />
      </mesh>
      <group ref={legs}>
        <LegsStand pants={look.pants} />
      </group>
      <Torso L={look} badge={badge} />
      <ArmsStand L={look} />
      <Face L={look} />
    </group>
  );
}

/** Keeps the name tags (plain DOM, drawn over the canvas) glued to their spot in the 3D scene. */
function Labels({ anchors, layer, live }: { anchors: { id: string; pos: [number, number, number] }[]; layer: HTMLElement | null; live: MutableRefObject<Live> }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  const spots = useMemo(() => new Map(anchors.map((a) => [a.id, a.pos])), [anchors]);
  useFrame(({ camera, size }) => {
    if (!layer) return;
    for (const el of Array.from(layer.children) as HTMLElement[]) {
      const pos = live.current.get(el.dataset.anchor ?? "") ?? spots.get(el.dataset.anchor ?? "");
      if (!pos) {
        el.style.opacity = "0";
        continue;
      }
      v.set(pos[0], pos[1], pos[2]).project(camera);
      el.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * size.width).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * size.height).toFixed(1)}px, 0) translate(-50%, -50%)`;
      el.style.opacity = "1";
    }
  });
  return null;
}

export type OfficeSceneProps = {
  /** Each floor's logo (a picture), or "" */
  logos?: string[];
  list: Assistant[];
  /** Assistants with an open order: they sit at their desk. The rest go to the common areas. */
  busyIds: Set<string>;
  /** Assistants with something to tell the person: a mark over their head */
  waitingIds: Set<string>;
  layout: Layout;
  env: Env;
  places: Map<string, Place>;
  cfg: import("@/lib/assistants").OfficeConfig;
  selectedId: string | null;
  freshId: string | null;
  onSelect: (id: string | null) => void;
  /** The DOM layer holding the name tags and the hire button; the scene moves each child to its anchor */
  layer: HTMLElement | null;
  anchors: { id: string; pos: [number, number, number] }[];
  cmd: SceneCmd;
  /** Keyboard walking is on only while nothing else (a dialog, a field) needs the keys */
  keysOn: boolean;
  /** Who you are next to: the one Enter talks to */
  onNear: (id: string | null) => void;
  initial: string;
  /** How "Tú" looks */
  me: Look;
  accent: string;
  dark: boolean;
  reduced: boolean;
};

/** The land the offices stand on, so they don't float on an empty background: grass with a soil edge, a stone path around each office, and trees. */
function Ground({ lay, night }: { lay: Layout; night: boolean }) {
  const M = 0;
  const b = lay.bounds;
  const w = b.w + M * 2;
  const d = b.d + M * 2;
  const grass = night ? "#3f6b46" : "#7fc46a";
  const grass2 = night ? "#37603e" : "#72b85d";
  const soil = night ? "#5a4636" : "#9a7650";
  const trees = useMemo(() => {
    const out: { x: number; z: number; s: number; k: number }[] = [];
    const nx = Math.max(3, Math.round(w / 4.2));
    const nz = Math.max(3, Math.round(d / 4.2));
    for (let i = 0; i <= nx; i++) {
      const x = b.cx - w / 2 + 1.1 + ((w - 2.2) * i) / nx;
      out.push({ x, z: b.cz - d / 2 + 1.1, s: 0.8 + ((i * 7) % 3) * 0.18, k: i }, { x, z: b.cz + d / 2 - 1.1, s: 0.8 + ((i * 5) % 3) * 0.18, k: i + 40 });
    }
    for (let i = 1; i < nz; i++) {
      const z = b.cz - d / 2 + 1.1 + ((d - 2.2) * i) / nz;
      out.push({ x: b.cx - w / 2 + 1.1, z, s: 0.8 + ((i * 3) % 3) * 0.18, k: i + 80 }, { x: b.cx + w / 2 - 1.1, z, s: 0.8 + ((i * 11) % 3) * 0.18, k: i + 120 });
    }
    return out;
  }, [b.cx, b.cz, w, d]);
  return (
    <group>
      <mesh position={[b.cx, -0.62, b.cz]} receiveShadow>
        <boxGeometry args={[w + 0.5, 1, d + 0.5]} />
        <meshStandardMaterial color={soil} roughness={1} />
      </mesh>
      <mesh position={[b.cx, -0.1, b.cz]} receiveShadow>
        <boxGeometry args={[w, 0.2, d]} />
        <meshStandardMaterial color={grass} roughness={1} />
      </mesh>
      {/* lighter mowing stripes */}
      {Array.from({ length: Math.floor(w / 2.4) }, (_, i) => (
        <mesh key={i} position={[b.cx - w / 2 + 1.2 + i * 2.4, 0.005, b.cz]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.2, d]} />
          <meshStandardMaterial color={grass2} roughness={1} />
        </mesh>
      ))}
      {lay.view.mode === "all" && (() => {
        const { cw, ch, cols, rows } = lay.grid;
        const lane = night ? "#8a8470" : "#d8cfb2";
        const gw = cols * cw - (cw - 0) + (cw - 3.2); // width of the block of offices
        const top = -(rows * ch - 3.2) / 2;
        const bottom = lay.plaza.top;
        const out: React.JSX.Element[] = [];
        for (let r = 0; r < rows; r++) {
          const z = (r - (rows - 1) / 2) * ch + ch / 2;
          const zz = r === rows - 1 ? (top + (rows * ch - 3.2) + bottom) / 2 - 0 : z;
          out.push(<mesh key={`h${r}`} position={[0, 0.02, r === rows - 1 ? (bottom - (bottom - (rows * ch - 3.2) / 2) / 2) : zz]} receiveShadow><boxGeometry args={[cols * cw - 1.2, 0.03, 1.5]} /><meshStandardMaterial color={lane} roughness={0.9} /></mesh>);
        }
        for (let c = 0; c < cols; c++) {
          const x = ((c % cols) - (cols - 1) / 2) * cw + cw / 2;
          out.push(<mesh key={`v${c}`} position={[x, 0.02, (top + bottom) / 2]} receiveShadow><boxGeometry args={[1.5, 0.03, bottom - top - 1.2]} /><meshStandardMaterial color={lane} roughness={0.9} /></mesh>);
        }
        void gw;
        return out;
      })()}
      {trees.map((tr) => (
        <group key={tr.k} position={[tr.x, 0, tr.z]} scale={tr.s}>
          <mesh position={[0, 0.45, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.17, 0.9, 6]} />
            <meshStandardMaterial color="#7a5233" roughness={1} />
          </mesh>
          <mesh position={[0, 1.3, 0]} castShadow>
            <icosahedronGeometry args={[0.72, 0]} />
            <meshStandardMaterial color={night ? "#2f8a4d" : "#3f9d4f"} roughness={0.9} flatShading />
          </mesh>
          <mesh position={[0.25, 1.85, 0.05]} castShadow>
            <icosahedronGeometry args={[0.45, 0]} />
            <meshStandardMaterial color={night ? "#37a05a" : "#52b45f"} roughness={0.9} flatShading />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Styles that are a plain office or park: on the campus grass they have no slab of their own. The themed ones (sea, snow, desert…) keep their floor. */
const GROUNDED = new Set<string>(["coworking", "loft", "oficina", "parque"]);

export default function OfficeScene({ logos, list, busyIds, waitingIds, layout: lay, env, places, cfg, selectedId, freshId, onSelect, layer, anchors, cmd, keysOn, onNear, me, initial, accent, dark, reduced }: OfficeSceneProps) {
  const cam = useRef<Cam>(new Cam());
  const live = useRef<Live>(new Map());
  const px = useRef(new Scale());
  const [nav] = useState(() => new Nav());
  const t = THEME[env];
  const bySeat = useMemo(() => new Map(list.map((a) => [seatKey(a), a])), [list]);
  const night = dark || env === "espacio" || env === "neon";
  const grounded = lay.view.mode === "all" || (lay.view.mode === "solo" && lay.focus === 0 && env === "oficina");
  const below = useMemo(() => (lay.view.mode === "solo" ? lay.plans.slice(0, lay.focus).reverse() : []), [lay]);

  // "Ir a …": the person walks to where that assistant is now.
  useEffect(() => {
    if (cmd.kind !== "walk" || !cmd.id) return;
    const p = live.current.get(cmd.id);
    if (!p) return;
    const o = lay.origin(lay.focus);
    nav.go(lay.focus, p[0] - o.x - 0.8, p[2] - o.z + 0.5);
  }, [cmd, lay, nav]);

  return (
    <Canvas
      orthographic
      shadows="percentage"
      dpr={[1, 1.75]}
      frameloop={reduced ? "demand" : "always"}
      gl={{ alpha: true, antialias: true }}
      style={{ touchAction: "none" }}
      onPointerMissed={() => {
        if (!cam.current.moved) onSelect(null);
      }}
    >
      <Rig lay={lay} cam={cam} reduced={reduced} cmd={cmd} live={live} px={px} />
      <Labels anchors={anchors} layer={layer} live={live} />
      <ambientLight intensity={night ? 0.85 : 1.1} />
      <directionalLight position={[8, 18, 6]} intensity={night ? 1.2 : 1.6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-26} shadow-camera-right={26} shadow-camera-top={26} shadow-camera-bottom={-26} shadow-bias={-0.0004} />
      {grounded && <Ground lay={lay} night={night} />}
      {lay.view.mode === "solo" && below.length > 0 && <Tower below={below} t={t} />}
      <Plaza plaza={lay.plaza} env={cfg.env} cam={cam} bare={grounded} night={night} />
      {lay.view.mode === "solo" && (
        <mesh position={[0, 0.02, lay.plaza.top - 1.3]} receiveShadow>
          <boxGeometry args={[3.2, 0.08, 2.9]} />
          <meshStandardMaterial color={t.base} roughness={0.8} />
        </mesh>
      )}
      {lay.shown.map((f) => {
        const plan = lay.plans[f];
        const o = lay.origin(f);
        return (
          <group key={f}>
            <Floor env={envOf(cfg, f)} plan={plan} ox={o.x} oz={o.z} accent={accent} cam={cam} bare={grounded && GROUNDED.has(envOf(cfg, f))} night={night} logo={logos?.[f] ?? ""} name={cfg.floors[f]?.appId ? cfg.floors[f].name : ""} />
            {/* Double-click anywhere on the floor to walk there. */}
            <mesh position={[o.x, 0.12, o.z]} rotation={[-Math.PI / 2, 0, 0]} onDoubleClick={(e) => (e.stopPropagation(), nav.go(f, e.point.x - o.x, e.point.z - o.z))}>
              <planeGeometry args={[plan.w, plan.d]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {lay.view.mode === "solo" && plan.ext && (
              <mesh position={[lay.plaza.cx, 0.12, lay.plaza.cz]} rotation={[-Math.PI / 2, 0, 0]} onDoubleClick={(e) => (e.stopPropagation(), nav.go(f, e.point.x - o.x, e.point.z - o.z))}>
                <planeGeometry args={[lay.plaza.w, lay.plaza.d]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
            )}
            {plan.areas.flatMap((ap) =>
              Array.from({ length: ap.desks }, (_, slot) => {
                const d = deskAt(ap, slot);
                const a = bySeat.get(seatKey({ areaId: ap.id, slot }));
                return <Desk key={`${ap.id}:${slot}`} x={o.x + d.x} z={o.z + d.z} tint={a && busyIds.has(a.id) && a.active ? a.look.shirt : null} t={THEME[envOf(cfg, f)]} />;
              }),
            )}
          </group>
        );
      })}
      {list
        .filter((a) => lay.shown.includes(areaInfo(cfg, a.areaId)?.floor ?? -1))
        .map((a) => {
          const pl = places.get(a.id);
          return pl ? <Person key={`${a.id}:${lay.view.mode}:${lay.focus}`} a={a} place={pl} busy={busyIds.has(a.id)} waiting={waitingIds.has(a.id)} initial={initial} selected={a.id === selectedId} fresh={a.id === freshId} reduced={reduced} accent={accent} cam={cam} live={live} onSelect={onSelect} /> : null;
        })}
      <Player lay={lay} look={me} cam={cam} live={live} keysOn={keysOn} nav={nav} onNear={onNear} noticeIds={waitingIds} reduced={reduced} />
    </Canvas>
  );
}
