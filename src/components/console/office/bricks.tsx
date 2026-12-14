"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";

/** Plastic bricks: the few shapes everything in the office is made of. */

export type V3 = [number, number, number];
/**
 * Where the camera is looking from and at. A class so React's lint rules see calls, not writes to a prop.
 * `zoom` is a multiple of "fit the whole floor", so 1 is always the full view.
 */
export class Cam {
  az = Math.PI / 4;
  target = Math.PI / 4;
  polar = 0.934;
  /** Where it looks (world x, z) and where it is heading */
  x = 0;
  z = 0;
  gx = 0;
  gz = 0;
  zoom = 1;
  zg = 1;
  /** True while a drag is going on or has just ended: that gesture is not a click */
  moved = false;
  /** Keeps the person ("Tú") in view; any drag of the scene turns it off */
  follow = true;
  turnBy(angle: number) {
    this.target += angle;
  }
  spin(angle: number) {
    this.az += angle;
    this.target += angle;
  }
  /** Dragging the scene: moves right away, no easing */
  drag(dx: number, dz: number) {
    this.x += dx;
    this.z += dz;
    this.gx = this.x;
    this.gz = this.z;
    this.follow = false;
  }
  /** The camera follows the person (or stops following) */
  chase(on = true) {
    this.follow = on;
    if (on) this.zg = Math.max(this.zg, 1.8);
  }
  look(x: number, z: number, zoom?: number) {
    this.gx = x;
    this.gz = z;
    if (zoom !== undefined) this.zg = zoom;
  }
  zoomBy(f: number) {
    this.zg = Math.min(5, Math.max(0.4, this.zg * f));
  }
  fit(cx: number, cz: number) {
    this.gx = cx;
    this.gz = cz;
    this.zg = 1;
    this.follow = false;
  }
  ease(dt: number, instant: boolean) {
    const k = instant ? 1 : Math.min(1, dt * 7);
    this.az += (this.target - this.az) * k;
    this.x += (this.gx - this.x) * k;
    this.z += (this.gz - this.z) * k;
    this.zoom += (this.zg - this.zoom) * k;
  }
}
export type Live = Map<string, [number, number, number]>;

export const mat = (color: string, rough = 0.4, o?: { glow?: boolean; op?: number }) => (
  <meshStandardMaterial color={color} roughness={rough} emissive={o?.glow ? color : "#000000"} emissiveIntensity={o?.glow ? 0.65 : 0} transparent={o?.op !== undefined} opacity={o?.op ?? 1} />
);

type Opt = { rot?: V3; r?: number; glow?: boolean; op?: number; cast?: boolean };
export function B({ p, s, c, rot, r, glow, op, cast = true }: Opt & { p: V3; s: V3; c: string }) {
  return (
    <mesh position={p} rotation={rot} castShadow={cast && op === undefined} receiveShadow>
      <boxGeometry args={s} />
      {mat(c, r, { glow, op })}
    </mesh>
  );
}
export function Cy({ p, r, h, c, r2, seg = 18, rot, rough, glow, op, cast = true }: Opt & { p: V3; r: number; h: number; c: string; r2?: number; seg?: number; rough?: number }) {
  return (
    <mesh position={p} rotation={rot} castShadow={cast && op === undefined} receiveShadow>
      <cylinderGeometry args={[r2 ?? r, r, h, seg]} />
      {mat(c, rough, { glow, op })}
    </mesh>
  );
}
export function Ba({ p, r, c, sy = 1, glow, op, half = false, cast = true }: Opt & { p: V3; r: number; c: string; sy?: number; half?: boolean }) {
  return (
    <mesh position={p} scale={[1, sy, 1]} castShadow={cast && op === undefined} receiveShadow>
      {half ? <sphereGeometry args={[r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /> : <sphereGeometry args={[r, 18, 14]} />}
      {mat(c, 0.4, { glow, op })}
    </mesh>
  );
}
export function To({ p, r, t, c, rot, sy = 1 }: { p: V3; r: number; t: number; c: string; rot?: V3; sy?: number }) {
  return (
    <mesh position={p} rotation={rot} scale={[1, 1, sy]} castShadow>
      <torusGeometry args={[r, t, 12, 28]} />
      {mat(c)}
    </mesh>
  );
}

/** Rows of round studs on a surface. One draw call for all of them. */
export function Studs({ x0, x1, z0, z1, y, pitch = 0.4, r = 0.11, color }: { x0: number; x1: number; z0: number; z1: number; y: number; pitch?: number; r?: number; color: string }) {
  const pts = useMemo(() => {
    const nx = Math.max(1, Math.round((x1 - x0) / pitch) + 1);
    const nz = Math.max(1, Math.round((z1 - z0) / pitch) + 1);
    const out: [number, number][] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) out.push([nx === 1 ? (x0 + x1) / 2 : x0 + (i * (x1 - x0)) / (nx - 1), nz === 1 ? (z0 + z1) / 2 : z0 + (j * (z1 - z0)) / (nz - 1)]);
    return out;
  }, [x0, x1, z0, z1, pitch]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    pts.forEach(([px, pz], i) => {
      o.position.set(px, y, pz);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  }, [pts, y]);
  return (
    <instancedMesh key={pts.length} ref={ref} args={[undefined, undefined, pts.length]} receiveShadow>
      <cylinderGeometry args={[r, r, 0.07, 12]} />
      {mat(color, 0.35)}
    </instancedMesh>
  );
}


/** Shows what is behind the plate from where the camera is, and hides what would be in front. */
export function Side({ at, cam, children }: { at: [number, number]; cam: MutableRefObject<Cam>; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const len = Math.hypot(at[0], at[1]) || 1;
  useFrame(() => {
    const m = g.current;
    if (m) m.visible = (at[0] * Math.sin(cam.current.az) + at[1] * Math.cos(cam.current.az)) / len < 0.3;
  });
  return <group ref={g}>{children}</group>;
}

