"use client";

import { useFrame } from "@react-three/fiber";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import type { Env, ZoneId } from "@/lib/assistants";
import { B, Ba, Cy, Side, Studs, To, type Cam } from "./bricks";
import { EXTRA, FH, ZW, type FloorPlan, type Plaza as PlazaPlan } from "./layout";
import { THEME, type Theme } from "./themes";

/** The size of the plate being drawn. The props were placed for the original 8.7 x 10 plate: X and Z keep each one at its edge when the plate is bigger or smaller. */
const W0 = 8.7;
const D0 = 10;
const DimsCtx = createContext({ W: W0, D: D0, zf: D0 / 2 });
const useDims = () => {
  const { W, D, zf } = useContext(DimsCtx);
  const X = (x: number) => (x < -0.5 ? x - (W - W0) / 2 : x > 0.5 ? x + (W - W0) / 2 : x);
  const Z = (z: number) => (z < -0.2 ? z - (D - D0) / 2 : z + (D - D0) / 2);
  return { W, D, zf, X, Z };
};

/* ---------- office ---------- */

function Wall({ side, accent, cam }: { side: "n" | "s" | "w" | "e"; accent: string; cam: MutableRefObject<Cam> }) {
  const { W, D } = useDims();
  const alongX = side === "n" || side === "s";
  const sg = side === "n" || side === "w" ? -1 : 1;
  const glass = (
    <meshStandardMaterial color="#a5d8ff" transparent opacity={0.7} roughness={0.15} />
  );
  return (
    <Side at={alongX ? [0, sg * D] : [sg * W, 0]} cam={cam}>
      {alongX ? (
        <group>
          <B p={[0, 1.2, sg * (D / 2 + 0.12)]} s={[W + 0.48, 2.4, 0.24]} c="#eef1f6" r={0.5} />
          <B p={[0, 1.7, sg * (D / 2 - 0.02)]} s={[W, 0.16, 0.05]} c={accent} cast={false} />
          {[-2.4, 2.4].map((wx) => (
            <mesh key={wx} position={[wx, 1.1, sg * (D / 2 - 0.02)]}>
              <boxGeometry args={[1.5, 0.9, 0.05]} />
              {glass}
            </mesh>
          ))}
          <Studs x0={-W / 2 - 0.1} x1={W / 2 + 0.1} z0={sg * (D / 2 + 0.12)} z1={sg * (D / 2 + 0.12)} y={2.435} r={0.09} color="#f8fafc" />
        </group>
      ) : (
        <group>
          <B p={[sg * (W / 2 + 0.12), 1.2, 0]} s={[0.24, 2.4, D]} c="#eef1f6" r={0.5} />
          <B p={[sg * (W / 2 - 0.02), 1.7, 0]} s={[0.05, 0.16, D]} c={accent} cast={false} />
          {[-2, 2].map((wz) => (
            <mesh key={wz} position={[sg * (W / 2 - 0.02), 1.1, wz]}>
              <boxGeometry args={[0.05, 0.9, 1.5]} />
              {glass}
            </mesh>
          ))}
          <Studs x0={sg * (W / 2 + 0.12)} x1={sg * (W / 2 + 0.12)} z0={-D / 2} z1={D / 2} y={2.435} r={0.09} color="#f8fafc" />
        </group>
      )}
    </Side>
  );
}

function Plant({ x, z, cam }: { x: number; z: number; cam: MutableRefObject<Cam> }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 0.2, 0]} s={[0.4, 0.4, 0.4]} c="#e8e2d6" />
        <B p={[0, 0.75, 0]} s={[0.5, 0.35, 0.5]} c="#2f9e5b" />
        <B p={[0.1, 1.1, 0.05]} s={[0.36, 0.25, 0.36]} c="#3fb56d" />
        <B p={[-0.08, 1.4, -0.04]} s={[0.22, 0.15, 0.22]} c="#58c987" />
      </group>
    </Side>
  );
}

/* ---------- countryside ---------- */

function FenceSide({ side, cam }: { side: "n" | "s" | "w" | "e"; cam: MutableRefObject<Cam> }) {
  const { W, D } = useDims();
  const alongX = side === "n" || side === "s";
  const sg = side === "n" || side === "w" ? -1 : 1;
  const posts = useMemo(() => {
    const out: number[] = [];
    const half = (alongX ? W : D) / 2 - 0.2;
    for (let v = -half; v <= half + 0.01; v += 0.95) out.push(v);
    return out;
  }, [alongX, W, D]);
  const fixed = alongX ? sg * (D / 2 - 0.12) : sg * (W / 2 - 0.12);
  return (
    <Side at={alongX ? [0, sg * D] : [sg * W, 0]} cam={cam}>
      {posts.map((v) => (
        <B key={v} p={alongX ? [v, 0.4, fixed] : [fixed, 0.4, v]} s={[0.14, 0.8, 0.14]} c="#a8743c" r={0.6} />
      ))}
      {[0.3, 0.62].map((y) => (
        <B key={y} p={alongX ? [0, y, fixed] : [fixed, y, 0]} s={alongX ? [W, 0.09, 0.07] : [0.07, 0.09, D]} c="#b8834a" r={0.6} />
      ))}
    </Side>
  );
}

function Tree({ x, z, cam }: { x: number; z: number; cam: MutableRefObject<Cam> }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 0.4, 0]} s={[0.24, 0.8, 0.24]} c="#7a4f26" r={0.7} />
        <B p={[0, 1.0, 0]} s={[1.0, 0.42, 1.0]} c="#2f8f3f" />
        <B p={[0, 1.5, 0]} s={[0.75, 0.42, 0.75]} c="#3da34d" />
        <B p={[0, 1.85, 0]} s={[0.45, 0.42, 0.45]} c="#58bb66" />
      </group>
    </Side>
  );
}

function Barn({ x, z, cam }: { x: number; z: number; cam: MutableRefObject<Cam> }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 0.55, 0]} s={[1.3, 1.1, 1.2]} c="#c2392b" />
        {[-1, 1].map((s) => (
          <B key={s} p={[s * 0.36, 1.32, 0]} s={[0.95, 0.09, 1.34]} c="#f1efe8" rot={[0, 0, -s * 0.72]} />
        ))}
        <B p={[0, 0.34, 0.61]} s={[0.46, 0.68, 0.03]} c="#f8fafc" />
      </group>
    </Side>
  );
}

const Hay = ({ x, z }: { x: number; z: number }) => <Cy p={[x, 0.3, z]} r={0.3} h={0.55} c="#e8c04a" rot={[Math.PI / 2, 0, 0.3]} rough={0.7} />;

/* ---------- the moon ---------- */

function Crater({ x, z, r }: { x: number; z: number; r: number }) {
  return (
    <group position={[x, 0, z]}>
      <Cy p={[0, 0.03, 0]} r={r} h={0.05} c="#323a5c" seg={28} cast={false} />
      <Cy p={[0, 0.06, 0]} r={r * 0.62} h={0.05} c="#2a3150" seg={28} cast={false} />
      <To p={[0, 0.06, 0]} r={r} t={0.06} c="#5a6494" rot={[Math.PI / 2, 0, 0]} />
    </group>
  );
}

function Rocket({ x, z, cam }: { x: number; z: number; cam: MutableRefObject<Cam> }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <Cy p={[0, 0.9, 0]} r={0.36} h={1.8} c="#f1f5f9" seg={20} />
        <Cy p={[0, 2.2, 0]} r={0.02} r2={0.36} h={0.8} c="#ef4444" seg={20} />
        <Cy p={[0, 1.2, 0.3]} r={0.14} h={0.1} c="#38bdf8" rot={[Math.PI / 2, 0, 0]} glow />
        {[0, 1, 2].map((k) => (
          <group key={k} rotation={[0, (k * Math.PI * 2) / 3, 0]}>
            <B p={[0.42, 0.35, 0]} s={[0.3, 0.7, 0.08]} c="#ef4444" rot={[0, 0, -0.25]} />
          </group>
        ))}
        <Cy p={[0, 0.03, 0]} r={0.7} h={0.08} c="#64748b" />
      </group>
    </Side>
  );
}

function Ufo({ x, z, cam }: { x: number; z: number; cam: MutableRefObject<Cam> }) {
  const g = useRef<THREE.Group>(null);
  useFrame((s) => {
    if (g.current) g.current.position.y = 2.6 + Math.sin(s.clock.elapsedTime * 1.2) * 0.12;
  });
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <group ref={g} position={[0, 2.6, 0]}>
          <Cy p={[0, 0, 0]} r={0.75} r2={0.3} h={0.16} c="#94a3b8" seg={24} />
          <Ba p={[0, 0.06, 0]} r={0.36} c="#7dd3fc" half op={0.75} />
          {[0, 1, 2, 3, 4, 5].map((k) => (
            <Ba key={k} p={[Math.cos((k * Math.PI) / 3) * 0.58, -0.02, Math.sin((k * Math.PI) / 3) * 0.58]} r={0.06} c="#fde047" glow cast={false} />
          ))}
          <mesh position={[0, -1.3, 0]}>
            <cylinderGeometry args={[0.16, 0.7, 2.5, 20, 1, true]} />
            <meshBasicMaterial color="#fde68a" transparent opacity={0.14} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        </group>
      </group>
    </Side>
  );
}

/* ---------- the beach ---------- */

function Palm({ x, z, cam }: { x: number; z: number; cam: MutableRefObject<Cam> }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        {[0, 1, 2, 3].map((i) => (
          <B key={i} p={[i * 0.06, 0.3 + i * 0.5, 0]} s={[0.24 - i * 0.02, 0.52, 0.24 - i * 0.02]} c={i % 2 ? "#a9794a" : "#97683c"} r={0.7} />
        ))}
        <group position={[0.2, 2.1, 0]}>
          {[0, 1, 2, 3, 4].map((k) => (
            <group key={k} rotation={[0, k * 1.2566, 0]}>
              <B p={[0.5, -0.06, 0]} s={[1.0, 0.06, 0.3]} c={k % 2 ? "#2f9e5b" : "#3fb56d"} rot={[0, 0, -0.4]} />
            </group>
          ))}
          <Ba p={[0.08, -0.12, 0.08]} r={0.09} c="#7a4f26" />
          <Ba p={[-0.08, -0.12, -0.04]} r={0.09} c="#7a4f26" />
        </group>
      </group>
    </Side>
  );
}

function Umbrella({ x, z, cam }: { x: number; z: number; cam: MutableRefObject<Cam> }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 0.03, 0.2]} s={[0.8, 0.05, 1.4]} c="#38bdf8" rot={[0, 0.4, 0]} cast={false} />
        <Cy p={[0, 0.85, 0]} r={0.035} h={1.7} c="#f1f5f9" seg={8} />
        <Cy p={[0, 1.75, 0]} r={0.02} r2={1.0} h={0.45} c="#ef4444" seg={8} />
        <Ba p={[0, 2.0, 0]} r={0.06} c="#f8fafc" />
      </group>
    </Side>
  );
}

function Sandcastle({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <B p={[0, 0.2, 0]} s={[0.9, 0.4, 0.6]} c="#e4c26f" />
      {[-0.35, 0.35].map((tx) => (
        <group key={tx}>
          <B p={[tx, 0.55, 0]} s={[0.24, 0.5, 0.24]} c="#e9cc82" />
          <B p={[tx, 0.88, 0]} s={[0.3, 0.1, 0.3]} c="#e4c26f" />
        </group>
      ))}
      <B p={[0, 0.65, 0]} s={[0.03, 0.5, 0.03]} c="#f8fafc" />
      <B p={[0.08, 0.82, 0]} s={[0.16, 0.1, 0.02]} c="#ef4444" />
    </group>
  );
}

/* ---------- the snow ---------- */

function Pine({ x, z, cam }: { x: number; z: number; cam: MutableRefObject<Cam> }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 0.3, 0]} s={[0.22, 0.6, 0.22]} c="#6b4a2b" r={0.7} />
        {[
          [0.85, 1.1],
          [1.4, 0.85],
          [1.9, 0.55],
        ].map(([y, s]) => (
          <group key={y}>
            <B p={[0, y, 0]} s={[s, 0.42, s]} c="#2f6f4f" />
            <B p={[0, y + 0.23, 0]} s={[s * 0.8, 0.07, s * 0.8]} c="#f8fbff" />
          </group>
        ))}
      </group>
    </Side>
  );
}

function Igloo({ x, z, cam }: { x: number; z: number; cam: MutableRefObject<Cam> }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <Ba p={[0, 0, 0]} r={0.95} c="#f4f9ff" half />
        <B p={[0, 0.22, 0.85]} s={[0.5, 0.44, 0.5]} c="#e6f0fa" />
        <B p={[0, 0.2, 1.1]} s={[0.3, 0.4, 0.03]} c="#1e293b" cast={false} />
      </group>
    </Side>
  );
}

function Snowman({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Ba p={[0, 0.34, 0]} r={0.36} c="#ffffff" />
      <Ba p={[0, 0.84, 0]} r={0.27} c="#ffffff" />
      <Ba p={[0, 1.2, 0]} r={0.2} c="#ffffff" />
      <Cy p={[0, 1.2, 0.26]} r={0.01} r2={0.04} h={0.2} c="#f97316" rot={[Math.PI / 2, 0, 0]} />
      <Cy p={[0, 1.42, 0]} r={0.14} h={0.18} c="#1e293b" />
      {[-0.07, 0.07].map((ex) => (
        <Ba key={ex} p={[ex, 1.25, 0.17]} r={0.025} c="#1e293b" cast={false} />
      ))}
    </group>
  );
}

/* ---------- the candy ---------- */

function Lollipop({ x, z, c, cam }: { x: number; z: number; c: string; cam: MutableRefObject<Cam> }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <Cy p={[0, 0.7, 0]} r={0.045} h={1.4} c="#f8fafc" seg={8} />
        <Cy p={[0, 1.65, 0]} r={0.5} h={0.14} c={c} rot={[Math.PI / 2, 0, 0.5]} seg={28} />
        <Cy p={[0, 1.65, 0.05]} r={0.32} h={0.14} c="#ffffff" rot={[Math.PI / 2, 0, 0.5]} seg={28} />
        <Cy p={[0, 1.65, 0.1]} r={0.15} h={0.14} c={c} rot={[Math.PI / 2, 0, 0.5]} seg={28} />
      </group>
    </Side>
  );
}

function Donut({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <To p={[0, 0.2, 0]} r={0.38} t={0.17} c="#e8b57a" rot={[Math.PI / 2, 0, 0]} />
      <To p={[0, 0.3, 0]} r={0.38} t={0.17} c="#ff7aa8" rot={[Math.PI / 2, 0, 0]} sy={0.55} />
      {[
        [0.3, 0.1, "#fde047"],
        [-0.25, 0.22, "#38bdf8"],
        [0.05, -0.38, "#ffffff"],
        [-0.1, 0.4, "#a3e635"],
      ].map(([sx, sz, c], i) => (
        <B key={i} p={[sx as number, 0.5, sz as number]} s={[0.1, 0.03, 0.03]} c={c as string} rot={[0, i, 0]} cast={false} />
      ))}
    </group>
  );
}

function Cupcake({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Cy p={[0, 0.17, 0]} r={0.16} r2={0.22} h={0.34} c="#f4c27a" />
      <Ba p={[0, 0.42, 0]} r={0.23} c="#ff9ac1" sy={0.8} />
      <Ba p={[0, 0.66, 0]} r={0.06} c="#ef4444" />
    </group>
  );
}

function Gumdrops({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      {(
        [
          [0, 0, "#ef4444", 0.28],
          [0.5, 0.2, "#22c55e", 0.22],
          [-0.1, 0.55, "#facc15", 0.25],
        ] as const
      ).map(([gx, gz, c, r]) => (
        <Ba key={c} p={[gx, 0, gz]} r={r} c={c} half />
      ))}
    </group>
  );
}


/* ---------- jungle, desert, christmas, sea, castle, neon ---------- */

type CamRef = MutableRefObject<Cam>;

function JungleTree({ x, z, cam }: { x: number; z: number; cam: CamRef }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 1.2, 0]} s={[0.42, 2.4, 0.42]} c="#7a5230" r={0.8} />
        <B p={[0, 2.7, 0]} s={[1.5, 0.5, 1.5]} c="#1f7a3a" />
        <B p={[0.1, 3.15, -0.05]} s={[1.1, 0.45, 1.1]} c="#2f9a4c" />
        <B p={[0.15, 0.2, 0.3]} s={[0.1, 2.0, 0.1]} c="#4ade80" rot={[0.1, 0, 0.1]} />
      </group>
    </Side>
  );
}

function Fern({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      {[0, 1, 2, 3].map((k) => (
        <B key={k} p={[Math.cos(k * 1.57) * 0.2, 0.25, Math.sin(k * 1.57) * 0.2]} s={[0.12, 0.5, 0.5]} c={k % 2 ? "#22a04e" : "#16803c"} rot={[0, k * 1.57, 0.5]} cast={false} />
      ))}
    </group>
  );
}

function Totem({ x, z, cam }: { x: number; z: number; cam: CamRef }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        {["#b45309", "#dc2626", "#fbbf24"].map((c, i) => (
          <group key={i}>
            <B p={[0, 0.35 + i * 0.7, 0]} s={[0.6, 0.66, 0.6]} c={c} />
            <B p={[-0.12, 0.42 + i * 0.7, 0.31]} s={[0.1, 0.1, 0.03]} c="#1c1917" cast={false} />
            <B p={[0.12, 0.42 + i * 0.7, 0.31]} s={[0.1, 0.1, 0.03]} c="#1c1917" cast={false} />
          </group>
        ))}
      </group>
    </Side>
  );
}

function Pyramid({ x, z, cam }: { x: number; z: number; cam: CamRef }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        {[0, 1, 2, 3].map((i) => (
          <B key={i} p={[0, 0.25 + i * 0.5, 0]} s={[2.4 - i * 0.6, 0.5, 2.4 - i * 0.6]} c={i % 2 ? "#e6c07a" : "#d9ae62"} />
        ))}
      </group>
    </Side>
  );
}

function Cactus({ x, z, cam }: { x: number; z: number; cam: CamRef }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 0.7, 0]} s={[0.32, 1.4, 0.32]} c="#3f9d4f" />
        <B p={[-0.3, 0.85, 0]} s={[0.28, 0.16, 0.2]} c="#3f9d4f" />
        <B p={[-0.4, 1.1, 0]} s={[0.16, 0.45, 0.2]} c="#3f9d4f" />
        <B p={[0.3, 0.6, 0]} s={[0.28, 0.16, 0.2]} c="#3f9d4f" />
        <B p={[0.4, 0.85, 0]} s={[0.16, 0.45, 0.2]} c="#3f9d4f" />
        <B p={[0, 1.45, 0]} s={[0.1, 0.1, 0.1]} c="#f472b6" cast={false} />
      </group>
    </Side>
  );
}

function Dune({ x, z, s }: { x: number; z: number; s: number }) {
  return <B p={[x, 0.2 * s, z]} s={[1.8 * s, 0.4 * s, 1.1 * s]} c="#e8c882" r={0.9} />;
}

function XmasTree({ x, z, cam }: { x: number; z: number; cam: CamRef }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 0.2, 0]} s={[0.3, 0.4, 0.3]} c="#7a4a22" />
        {[0, 1, 2].map((i) => (
          <B key={i} p={[0, 0.7 + i * 0.5, 0]} s={[1.4 - i * 0.4, 0.5, 1.4 - i * 0.4]} c={i % 2 ? "#15803d" : "#166534"} />
        ))}
        <B p={[0, 2.25, 0]} s={[0.22, 0.22, 0.22]} c="#fde047" glow />
        {[[0.3, 0.8, 0.5, "#ef4444"], [-0.35, 1.3, 0.35, "#3b82f6"], [0.15, 1.75, 0.3, "#fbbf24"]].map(([bx, by, bz, c], i) => (
          <Ba key={i} p={[bx as number, by as number, bz as number]} r={0.08} c={c as string} glow cast={false} />
        ))}
      </group>
    </Side>
  );
}

function Gifts({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <B p={[0, 0.2, 0]} s={[0.5, 0.4, 0.5]} c="#ef4444" />
      <B p={[0, 0.2, 0]} s={[0.1, 0.42, 0.52]} c="#fde047" cast={false} />
      <B p={[0.5, 0.15, 0.1]} s={[0.36, 0.3, 0.36]} c="#3b82f6" />
      <B p={[0.5, 0.15, 0.1]} s={[0.1, 0.32, 0.38]} c="#f8fafc" cast={false} />
    </group>
  );
}

function CandyCane({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      {[0, 1, 2, 3].map((i) => (
        <B key={i} p={[0, 0.2 + i * 0.28, 0]} s={[0.14, 0.28, 0.14]} c={i % 2 ? "#ef4444" : "#f8fafc"} />
      ))}
      <B p={[0.1, 1.28, 0]} s={[0.34, 0.14, 0.14]} c="#ef4444" />
    </group>
  );
}

function Coral({ x, z, c, cam }: { x: number; z: number; c: string; cam: CamRef }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 0.4, 0]} s={[0.3, 0.8, 0.3]} c={c} />
        <B p={[-0.25, 0.7, 0]} s={[0.18, 0.5, 0.18]} c={c} rot={[0, 0, 0.4]} />
        <B p={[0.25, 0.8, 0]} s={[0.18, 0.55, 0.18]} c={c} rot={[0, 0, -0.4]} />
      </group>
    </Side>
  );
}

function Seaweed({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      {[0, 1, 2].map((i) => (
        <B key={i} p={[i % 2 ? 0.05 : -0.05, 0.25 + i * 0.35, 0]} s={[0.14, 0.38, 0.14]} c="#15a373" />
      ))}
    </group>
  );
}

function Chest({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <B p={[0, 0.2, 0]} s={[0.8, 0.4, 0.5]} c="#8a5a2b" />
      <B p={[0, 0.5, 0]} s={[0.8, 0.18, 0.5]} c="#a8743c" />
      <B p={[0, 0.34, 0.26]} s={[0.12, 0.16, 0.04]} c="#fbbf24" cast={false} />
      <B p={[0, 0.62, 0]} s={[0.5, 0.06, 0.3]} c="#fde047" glow cast={false} />
    </group>
  );
}

function Tower3({ x, z, cam }: { x: number; z: number; cam: CamRef }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, 1.2, 0]} s={[1.1, 2.4, 1.1]} c="#a8b0bf" />
        {[[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].map(([a, b], i) => (
          <B key={i} p={[a, 2.55, b]} s={[0.26, 0.3, 0.26]} c="#a8b0bf" />
        ))}
        <B p={[0, 0.6, 0.56]} s={[0.4, 0.8, 0.03]} c="#5b3a1e" cast={false} />
        <B p={[0.1, 2.9, 0]} s={[0.04, 0.5, 0.04]} c="#e2e8f0" />
        <B p={[0.28, 3.0, 0]} s={[0.4, 0.22, 0.03]} c="#dc2626" />
      </group>
    </Side>
  );
}

function Torch({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <B p={[0, 0.4, 0]} s={[0.1, 0.8, 0.1]} c="#5b3a1e" />
      <Ba p={[0, 0.88, 0]} r={0.13} c="#fb923c" glow cast={false} />
    </group>
  );
}

function Skyscraper({ x, z, h, c, cam }: { x: number; z: number; h: number; c: string; cam: CamRef }) {
  return (
    <Side at={[x, z]} cam={cam}>
      <group position={[x, 0, z]}>
        <B p={[0, h / 2, 0]} s={[0.9, h, 0.9]} c="#1e1b3a" />
        {Array.from({ length: Math.floor(h / 0.5) }, (_, i) => (
          <B key={i} p={[0, 0.4 + i * 0.5, 0.46]} s={[0.6, 0.14, 0.02]} c={i % 3 ? c : "#1e1b3a"} glow={i % 3 !== 0} cast={false} />
        ))}
      </group>
    </Side>
  );
}

function NeonSign({ x, z, c }: { x: number; z: number; c: string }) {
  return (
    <group position={[x, 0, z]}>
      <B p={[0, 0.5, 0]} s={[0.05, 1.0, 0.05]} c="#334155" />
      <B p={[0, 1.05, 0]} s={[0.7, 0.3, 0.05]} c={c} glow />
    </group>
  );
}

/* ---------- the lounge: where an assistant with nothing to do goes ---------- */

function Pool({ t, env, w, d }: { t: Theme; env: Env; w: number; d: number }) {
  return (
    <group>
      {[
        [0, -d / 2 - 0.1, w + 0.4, 0.2],
        [0, d / 2 + 0.1, w + 0.4, 0.2],
      ].map(([px, pz, sw, sd]) => (
        <B key={pz} p={[px, 0.13, pz]} s={[sw, 0.26, sd]} c={t.poolRim} />
      ))}
      {[-1, 1].map((sg) => (
        <B key={sg} p={[sg * (w / 2 + 0.1), 0.13, 0]} s={[0.2, 0.26, d]} c={t.poolRim} />
      ))}
      <B p={[0, 0.05, 0]} s={[w, 0.1, d]} c={t.poolRim} cast={false} />
      <mesh position={[0, 0.17, 0]}>
        <boxGeometry args={[w, 0.06, d]} />
        <meshStandardMaterial color={t.pool} roughness={0.12} transparent opacity={env === "dulces" ? 0.92 : 0.78} emissive={t.glow ? t.pool : "#000000"} emissiveIntensity={t.glow ? 0.5 : 0} />
      </mesh>
      {env === "campo" &&
        [
          [-1.1, -0.5],
          [0.9, 0.4],
          [0.2, -0.7],
        ].map(([lx, lz]) => <Cy key={lx} p={[lx, 0.21, lz]} r={0.22} h={0.02} c="#3da34d" seg={14} cast={false} />)}
      {env === "nieve" &&
        [-1, 0, 1].map((k) => <B key={k} p={[k * 0.9, 0.5 + Math.abs(k) * 0.1, 0.2]} s={[0.35, 0.5, 0.35]} c="#ffffff" op={0.25} />)}
      {env === "dulces" && <Ba p={[0.6, 0.22, 0.2]} r={0.2} c="#ef4444" cast={false} />}
    </group>
  );
}

/** A common area as a room of the building: tiled deck, glass walls on the sides away from the camera (the ones in front drop out of the way, as in the offices), corner posts, a beam frame and an accent band. `w` x `d` is what the room holds. */
function Room({ w, d, accent, deck, cam, children }: { w: number; d: number; accent: string; deck: string; cam: MutableRefObject<Cam>; children: ReactNode }) {
  const H = 2.5;
  const mat = <meshStandardMaterial color="#cfeaff" transparent opacity={0.34} roughness={0.08} depthWrite={false} />;
  const nx = Math.max(2, Math.round(w / 1.7));
  const nz = Math.max(2, Math.round(d / 1.7));
  const wall = (along: "x" | "z", sign: 1 | -1) => {
    const L = along === "x" ? w : d;
    const n = along === "x" ? nx : nz;
    const off = (along === "x" ? d : w) / 2 * sign;
    const pos = (t: number, y: number): [number, number, number] => (along === "x" ? [t, y, off] : [off, y, t]);
    const dim = (len: number, h: number, th: number): [number, number, number] => (along === "x" ? [len, h, th] : [th, h, len]);
    return (
      <Side key={`${along}${sign}`} at={along === "x" ? [0, sign * 10] : [sign * 10, 0]} cam={cam}>
        <B p={pos(0, 0.3)} s={dim(L, 0.5, 0.16)} c="#f1f5f9" />
        <mesh position={pos(0, 0.55 + (H - 0.95) / 2)}>
          <boxGeometry args={dim(L, H - 0.95, 0.05)} />
          {mat}
        </mesh>
        {Array.from({ length: n + 1 }, (_, i) => (
          <B key={i} p={pos(-L / 2 + (L / n) * i, 0.55 + (H - 0.95) / 2)} s={dim(0.09, H - 0.95, 0.12)} c="#e2e8f0" cast={false} />
        ))}
        <B p={pos(0, H - 0.2)} s={dim(L, 0.4, 0.2)} c={accent} />
      </Side>
    );
  };
  return (
    <group>
      <B p={[0, 0.05, 0]} s={[w, 0.1, d]} c={deck} cast={false} />
      {/* a low kerb all around so every side reads as a room even when its wall is out of the way */}
      {[-1, 1].map((sg) => (
        <group key={sg}>
          <B p={[0, 0.12, (sg * d) / 2]} s={[w, 0.16, 0.14]} c="#f1f5f9" cast={false} />
          <B p={[(sg * w) / 2, 0.12, 0]} s={[0.14, 0.16, d]} c="#f1f5f9" cast={false} />
        </group>
      ))}
      {wall("x", -1)}
      {wall("x", 1)}
      {wall("z", -1)}
      {wall("z", 1)}
      {[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].map(([sx, sz]) => (
        <group key={`${sx}${sz}`}>
          <B p={[(sx * w) / 2, H / 2, (sz * d) / 2]} s={[0.22, H, 0.22]} c="#e2e8f0" />
          <B p={[(sx * w) / 2, H - 0.2, (sz * d) / 2]} s={[0.3, 0.4, 0.3]} c={accent} />
        </group>
      ))}
      {children}
    </group>
  );
}

function Cafe({ t, cam, at }: { t: Theme; cam: MutableRefObject<Cam>; at: [number, number] }) {
  return (
    <group>
      <B p={[0, 0.45, 0]} s={[2.6, 0.9, 0.55]} c={t.counter} />
      <B p={[0, 0.93, 0]} s={[2.74, 0.08, 0.7]} c="#f8fafc" />
      <B p={[-0.8, 1.15, 0]} s={[0.4, 0.38, 0.3]} c="#334155" />
      <Cy p={[-0.8, 1.38, 0]} r={0.05} h={0.08} c="#94a3b8" />
      {[0.1, 0.4, 0.8].map((cx) => (
        <Cy key={cx} p={[cx, 1.03, 0.08]} r={0.07} h={0.12} c="#ffffff" seg={12} />
      ))}
      <Cy p={[0.95, 1.07, 0]} r={0.18} r2={0.1} h={0.2} c="#f59e0b" seg={12} />
      <Side at={at} cam={cam}>
        <B p={[0, 1.85, 0.05]} s={[2.9, 0.1, 0.9]} c={t.awning} rot={[0.22, 0, 0]} />
        {[-1.1, -0.37, 0.37, 1.1].map((sx) => (
          <B key={sx} p={[sx, 1.85, 0.08]} s={[0.36, 0.115, 0.92]} c="#f8fafc" rot={[0.22, 0, 0]} />
        ))}
        {[-1.4, 1.4].map((px) => (
          <B key={px} p={[px, 1.0, -0.25]} s={[0.08, 2.0, 0.08]} c="#e2e8f0" />
        ))}
      </Side>
    </group>
  );
}

/* ---------- one floor ---------- */

/* ---------- coworking, loft, park ---------- */

/** A low glass screen on one side: it keeps the light and the view, and does not wall anyone in. */
function GlassSide({ side, accent, cam }: { side: "n" | "w"; accent: string; cam: MutableRefObject<Cam> }) {
  const { W, D } = useDims();
  const alongX = side === "n";
  const mat = <meshStandardMaterial color="#cfeaff" transparent opacity={0.45} roughness={0.1} />;
  return (
    <Side at={alongX ? [0, -D] : [-W, 0]} cam={cam}>
      {alongX ? (
        <group>
          <B p={[0, 0.06, -(D / 2 - 0.05)]} s={[W, 0.12, 0.1]} c={accent} cast={false} />
          <mesh position={[0, 0.7, -(D / 2 - 0.05)]}><boxGeometry args={[W, 1.3, 0.05]} />{mat}</mesh>
        </group>
      ) : (
        <group>
          <B p={[-(W / 2 - 0.05), 0.06, 0]} s={[0.1, 0.12, D]} c={accent} cast={false} />
          <mesh position={[-(W / 2 - 0.05), 0.7, 0]}><boxGeometry args={[0.05, 1.3, D]} />{mat}</mesh>
        </group>
      )}
    </Side>
  );
}

function Beanbag({ x, z, c }: { x: number; z: number; c: string }) {
  return (
    <group position={[x, 0, z]}>
      <Cy p={[0, 0.2, 0]} r={0.36} h={0.4} c={c} rough={0.9} />
      <Cy p={[0, 0.47, 0]} r={0.26} h={0.16} c={c} rough={0.9} />
    </group>
  );
}

function Bench({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <B p={[0, 0.3, 0]} s={[1.1, 0.1, 0.4]} c="#b8834a" r={0.6} />
      <B p={[-0.45, 0.15, 0]} s={[0.1, 0.3, 0.36]} c="#7a4f26" />
      <B p={[0.45, 0.15, 0]} s={[0.1, 0.3, 0.36]} c="#7a4f26" />
    </group>
  );
}

function Lamp({ x, z, c }: { x: number; z: number; c: string }) {
  return (
    <group position={[x, 0, z]}>
      <B p={[0, 0.65, 0]} s={[0.07, 1.3, 0.07]} c="#2b2b2b" />
      <Cy p={[0, 1.4, 0]} r={0.26} h={0.3} c={c} rough={0.6} />
    </group>
  );
}

function Decor({ env, accent, cam }: { env: Env; accent: string; cam: MutableRefObject<Cam> }) {
  const { X, Z, W, D } = useDims();
  switch (env) {
    case "coworking":
      return (
        <>
          <GlassSide side="n" accent={accent} cam={cam} />
          <GlassSide side="w" accent={accent} cam={cam} />
          <Plant x={X(3.85)} z={Z(-4.4)} cam={cam} />
          <Plant x={X(-3.85)} z={Z(0.95)} cam={cam} />
          <Beanbag x={X(3.6)} z={Z(0.8)} c="#f2b134" />
          <Beanbag x={X(3.0)} z={Z(1.1)} c="#e56b6f" />
        </>
      );
    case "loft":
      return (
        <>
          <Side at={[0, -10]} cam={cam}>
            <B p={[0, 1.2, -(D / 2 + 0.12)]} s={[W + 0.48, 2.4, 0.24]} c="#a8553a" r={0.85} />
          </Side>
          <GlassSide side="w" accent={accent} cam={cam} />
          <Lamp x={X(-3.2)} z={Z(-4.0)} c="#f2b134" />
          <Lamp x={X(3.4)} z={Z(-4.0)} c="#e0703a" />
          <Beanbag x={X(3.6)} z={Z(0.8)} c="#e0703a" />
          <Beanbag x={X(-3.5)} z={Z(1.2)} c="#2d9c8f" />
          <Plant x={X(3.85)} z={Z(-1.6)} cam={cam} />
        </>
      );
    case "parque":
      return (
        <>
          <Tree x={X(-3.7)} z={Z(-4.2)} cam={cam} />
          <Tree x={X(3.8)} z={Z(-4.0)} cam={cam} />
          <Tree x={X(-3.85)} z={Z(0.9)} cam={cam} />
          <Tree x={X(3.9)} z={Z(1.0)} cam={cam} />
          <Bench x={X(3.5)} z={Z(-1.8)} />
          <Bench x={X(-3.4)} z={Z(-1.8)} />
        </>
      );
    case "oficina":
      return (
        <>
          {(["n", "s", "w", "e"] as const).map((s) => (
            <Wall key={s} side={s} accent={accent} cam={cam} />
          ))}
          <Plant x={X(3.85)} z={Z(-4.4)} cam={cam} />
          <Plant x={X(-3.85)} z={Z(0.95)} cam={cam} />
        </>
      );
    case "campo":
      return (
        <>
          {(["n", "s", "w", "e"] as const).map((s) => (
            <FenceSide key={s} side={s} cam={cam} />
          ))}
          <Barn x={X(3.2)} z={Z(-4.0)} cam={cam} />
          <Tree x={X(-3.7)} z={Z(-4.2)} cam={cam} />
          <Tree x={X(-3.85)} z={Z(0.9)} cam={cam} />
          <Tree x={X(3.9)} z={Z(1.0)} cam={cam} />
          <Hay x={X(3.85)} z={Z(-1.4)} />
          <Hay x={X(3.85)} z={Z(-0.6)} />
        </>
      );
    case "espacio":
      return (
        <>
          <Crater x={X(-3.5)} z={Z(-1.7)} r={0.7} />
          <Crater x={X(3.6)} z={Z(-1.0)} r={0.55} />
          <Crater x={X(0.4)} z={Z(-4.4)} r={0.8} />
          <Rocket x={X(3.5)} z={Z(-4.1)} cam={cam} />
          <Ufo x={X(-3.2)} z={Z(-4.0)} cam={cam} />
          <B p={[X(-3.9), 0.35, Z(1.0)]} s={[0.04, 0.7, 0.04]} c="#e2e8f0" />
          <B p={[X(-3.75), 0.58, Z(1.0)]} s={[0.32, 0.2, 0.03]} c="#f472b6" />
        </>
      );
    case "playa":
      return (
        <>
          <Palm x={X(-3.7)} z={Z(-4.2)} cam={cam} />
          <Palm x={X(3.9)} z={Z(-3.4)} cam={cam} />
          <Palm x={X(-3.95)} z={Z(0.8)} cam={cam} />
          <Umbrella x={X(3.7)} z={Z(0.3)} cam={cam} />
          <Sandcastle x={X(0.2)} z={Z(-4.4)} />
          <Ba p={[X(-3.8), 0.28, Z(-1.9)]} r={0.28} c="#f8fafc" />
          <To p={[X(-3.8), 0.28, Z(-1.9)]} r={0.28} t={0.05} c="#ef4444" rot={[Math.PI / 2, 0, 0]} />
        </>
      );
    case "nieve":
      return (
        <>
          <Pine x={X(-3.8)} z={Z(-4.2)} cam={cam} />
          <Pine x={X(3.95)} z={Z(-3.7)} cam={cam} />
          <Pine x={X(-3.95)} z={Z(0.6)} cam={cam} />
          <Igloo x={X(3.3)} z={Z(-4.0)} cam={cam} />
          <Snowman x={X(3.9)} z={Z(0.8)} />
          <B p={[X(0.4), 0.2, Z(-4.4)]} s={[0.6, 0.4, 0.5]} c="#cfe9ff" op={0.8} />
        </>
      );
    case "selva":
      return (
        <>
          <JungleTree x={X(-3.7)} z={Z(-4.2)} cam={cam} />
          <JungleTree x={X(3.9)} z={Z(-3.6)} cam={cam} />
          <JungleTree x={X(-3.9)} z={Z(0.8)} cam={cam} />
          <Totem x={X(3.4)} z={Z(-4.2)} cam={cam} />
          <Fern x={X(-2.8)} z={Z(-4.4)} />
          <Fern x={X(2.2)} z={Z(-4.4)} />
          <Fern x={X(3.9)} z={Z(0.9)} />
          <Fern x={X(-3.9)} z={Z(-1.8)} />
        </>
      );
    case "desierto":
      return (
        <>
          <Pyramid x={X(3.1)} z={Z(-3.9)} cam={cam} />
          <Cactus x={X(-3.7)} z={Z(-4.1)} cam={cam} />
          <Cactus x={X(-3.9)} z={Z(0.9)} cam={cam} />
          <Cactus x={X(3.9)} z={Z(0.8)} cam={cam} />
          <Dune x={X(0.3)} z={Z(-4.4)} s={1.1} />
          <Dune x={X(-3.3)} z={Z(-2.0)} s={0.8} />
          <B p={[X(3.8), 0.1, Z(-1.4)]} s={[0.4, 0.2, 0.3]} c="#9a7b4f" />
        </>
      );
    case "navidad":
      return (
        <>
          <XmasTree x={X(-3.7)} z={Z(-4.1)} cam={cam} />
          <XmasTree x={X(3.9)} z={Z(-3.7)} cam={cam} />
          <XmasTree x={X(-3.95)} z={Z(0.7)} cam={cam} />
          <Gifts x={X(-2.6)} z={Z(-4.4)} />
          <Gifts x={X(3.4)} z={Z(0.9)} />
          <CandyCane x={X(0.4)} z={Z(-4.5)} />
          <CandyCane x={X(0.9)} z={Z(-4.5)} />
          <Snowman x={X(3.7)} z={Z(-1.4)} />
        </>
      );
    case "mar":
      return (
        <>
          <Coral x={X(-3.7)} z={Z(-4.2)} c="#fb7185" cam={cam} />
          <Coral x={X(-2.9)} z={Z(-4.4)} c="#fb923c" cam={cam} />
          <Coral x={X(3.9)} z={Z(-3.5)} c="#c084fc" cam={cam} />
          <Coral x={X(-3.9)} z={Z(0.8)} c="#f472b6" cam={cam} />
          <Seaweed x={X(0.3)} z={Z(-4.5)} />
          <Seaweed x={X(0.7)} z={Z(-4.5)} />
          <Seaweed x={X(3.9)} z={Z(0.9)} />
          <Chest x={X(3.0)} z={Z(-4.2)} />
          <Ba p={[X(-3.8), 0.2, Z(-1.9)]} r={0.2} c="#f8fafc" />
        </>
      );
    case "castillo":
      return (
        <>
          <Tower3 x={X(-3.5)} z={Z(-4.1)} cam={cam} />
          <Tower3 x={X(3.6)} z={Z(-4.1)} cam={cam} />
          <Torch x={X(-3.9)} z={Z(0.9)} />
          <Torch x={X(3.9)} z={Z(0.9)} />
          <Torch x={X(-0.9)} z={Z(-4.6)} />
          <Torch x={X(1.4)} z={Z(-4.6)} />
          <B p={[X(0.3), 0.9, Z(-4.7)]} s={[0.9, 1.2, 0.08]} c="#7c3aed" />
        </>
      );
    case "neon":
      return (
        <>
          <Skyscraper x={X(-3.5)} z={Z(-4.1)} h={3.2} c="#22d3ee" cam={cam} />
          <Skyscraper x={X(-2.2)} z={Z(-4.4)} h={2.2} c="#f0abfc" cam={cam} />
          <Skyscraper x={X(3.7)} z={Z(-4.0)} h={3.6} c="#fde047" cam={cam} />
          <NeonSign x={X(-3.9)} z={Z(0.9)} c="#ec4899" />
          <NeonSign x={X(3.9)} z={Z(0.9)} c="#22d3ee" />
          <B p={[X(0.3), 0.02, Z(-4.4)]} s={[2.2, 0.03, 0.3]} c="#d946ef" glow cast={false} />
        </>
      );
    case "dulces":
      return (
        <>
          <Lollipop x={X(-3.8)} z={Z(-4.3)} c="#ef4444" cam={cam} />
          <Lollipop x={X(3.8)} z={Z(-4.2)} c="#8b5cf6" cam={cam} />
          <Lollipop x={X(3.95)} z={Z(0.6)} c="#22c55e" cam={cam} />
          <Donut x={X(-3.85)} z={Z(0.9)} />
          <Cupcake x={X(0.3)} z={Z(-4.4)} />
          <Cupcake x={X(0.9)} z={Z(-4.4)} />
          <Gumdrops x={X(3.7)} z={Z(-1.5)} />
        </>
      );
  }
}

const RUGS = ["#60a5fa", "#f472b6", "#34d399", "#fbbf24", "#a78bfa", "#fb7185"];


/* ---------- extra common areas: one tile each, 4.6 wide, on the front strip ---------- */

const ZW_HALF = ZW / 2 - 0.25;

function Court() {
  const line = "#f8fafc";
  return (
    <group>
      <B p={[0, 0.06, 0]} s={[ZW - 0.5, 0.06, EXTRA - 0.5]} c="#d9822b" cast={false} />
      <B p={[0, 0.1, 0]} s={[ZW - 0.8, 0.02, 0.05]} c={line} cast={false} />
      <B p={[0, 0.1, EXTRA / 2 - 0.4]} s={[ZW - 0.8, 0.02, 0.05]} c={line} cast={false} />
      <B p={[0, 0.1, -EXTRA / 2 + 0.4]} s={[ZW - 0.8, 0.02, 0.05]} c={line} cast={false} />
      <B p={[ZW_HALF - 0.4, 0.1, 0]} s={[0.05, 0.02, EXTRA - 0.8]} c={line} cast={false} />
      <B p={[-ZW_HALF + 0.4, 0.1, 0]} s={[0.05, 0.02, EXTRA - 0.8]} c={line} cast={false} />
      <To p={[0, 0.11, 0]} r={0.45} t={0.025} c={line} rot={[Math.PI / 2, 0, 0]} />
      {[-1, 1].map((sx) => (
        <group key={sx} position={[sx * (ZW_HALF - 0.1), 0, 0]}>
          <Cy p={[0, 0.7, 0]} r={0.04} h={1.4} c="#64748b" seg={8} />
          <B p={[-sx * 0.12, 1.45, 0]} s={[0.05, 0.5, 0.7]} c="#f1f5f9" />
          <To p={[-sx * 0.3, 1.3, 0]} r={0.17} t={0.025} c="#ef4444" rot={[Math.PI / 2, 0, 0]} />
        </group>
      ))}
      <Ba p={[0.9, 0.22, 0.3]} r={0.16} c="#f97316" />
    </group>
  );
}

function Games() {
  const beans = ["#ef4444", "#3b82f6", "#facc15"];
  return (
    <group>
      <B p={[0, 0.06, 0]} s={[ZW - 0.5, 0.06, EXTRA - 0.5]} c="#a78bfa" cast={false} />
      {[-0.7, 0.7].map((lx) => (
        <B key={lx} p={[lx, 0.3, 0]} s={[0.08, 0.6, 0.7]} c="#475569" />
      ))}
      <B p={[0, 0.64, 0]} s={[1.9, 0.07, 1]} c="#15803d" />
      <B p={[0, 0.69, 0]} s={[0.03, 0.02, 1]} c="#f8fafc" cast={false} />
      <B p={[0, 0.78, 0]} s={[0.03, 0.18, 1.08]} c="#e2e8f0" op={0.8} />
      <Ba p={[0.5, 0.76, 0.2]} r={0.05} c="#f8fafc" />
      {beans.map((c, i) => (
        <Ba key={c} p={[-1.7 + i * 0.1, 0.2, -0.9 + i * 0.75]} r={0.3} sy={0.7} c={c} />
      ))}
    </group>
  );
}

function Garden() {
  return (
    <group>
      <B p={[0, 0.06, 0]} s={[ZW - 0.5, 0.06, EXTRA - 0.5]} c="#4ade80" cast={false} />
      {[[-1.5, -0.5, 1], [1.6, 0.4, 0.8], [-0.2, -0.9, 0.7]].map(([x, z, k], i) => (
        <group key={i} position={[x, 0, z]} scale={k}>
          <Cy p={[0, 0.35, 0]} r={0.08} h={0.7} c="#7c4a1e" seg={8} />
          <Cy p={[0, 1.0, 0]} r={0.55} r2={0.04} h={1} c="#15803d" seg={10} />
        </group>
      ))}
      <B p={[0.5, 0.32, 0.65]} s={[1.1, 0.07, 0.3]} c="#b0743c" />
      {[-0.45, 0.45].map((lx) => (
        <B key={lx} p={[0.5 + lx, 0.16, 0.65]} s={[0.07, 0.3, 0.26]} c="#59616f" />
      ))}
      <Ba p={[-1.1, 0.12, 0.6]} r={0.09} c="#f472b6" />
      <Ba p={[-0.9, 0.12, 0.8]} r={0.09} c="#facc15" />
    </group>
  );
}

function Gym() {
  return (
    <group>
      <B p={[0, 0.06, 0]} s={[ZW - 0.5, 0.06, EXTRA - 0.5]} c="#334155" cast={false} />
      {[-1.2, 0, 1.2].map((x) => (
        <B key={x} p={[x, 0.11, -0.4]} s={[0.9, 0.05, 1.5]} c="#3b82f6" cast={false} />
      ))}
      <B p={[-1.3, 0.32, 0.95]} s={[1.1, 0.14, 0.4]} c="#475569" />
      <B p={[-1.3, 0.14, 0.95]} s={[0.1, 0.28, 0.3]} c="#1e293b" />
      <Cy p={[-1.3, 0.55, 0.95]} r={0.04} h={1.3} c="#cbd5e1" seg={8} rot={[0, 0, Math.PI / 2]} />
      {[-0.65, 0.65].map((dx) => (
        <Cy key={dx} p={[-1.3 + dx, 0.55, 0.95]} r={0.2} h={0.1} c="#0f172a" seg={14} rot={[0, 0, Math.PI / 2]} />
      ))}
      {[0.6, 1.0, 1.4].map((x, i) => (
        <group key={x} position={[x, 0.16, 0.9]}>
          <Cy p={[0, 0, 0]} r={0.05} h={0.34} c="#cbd5e1" seg={8} rot={[0, 0, Math.PI / 2]} />
          <Ba p={[-0.17, 0, 0]} r={0.1 + i * 0.015} c="#ef4444" />
          <Ba p={[0.17, 0, 0]} r={0.1 + i * 0.015} c="#ef4444" />
        </group>
      ))}
    </group>
  );
}

const ROOM_LOOK: Record<ZoneId, { accent: string; deck: string }> = {
  cancha: { accent: "#f97316", deck: "#d8c3a0" },
  juegos: { accent: "#8b5cf6", deck: "#e4dff2" },
  jardin: { accent: "#22c55e", deck: "#dcebd2" },
  gym: { accent: "#ef4444", deck: "#d9dde4" },
};

const ZONE_ART: Record<ZoneId, () => React.JSX.Element> = { cancha: Court, juegos: Games, jardin: Garden, gym: Gym };

/** The shared plaza: one plate in front of the offices with the pool, the café and the extra areas. Everybody walks here when they have nothing to do. */
export function Plaza({ plaza, env, cam, bare = false, night = false }: { plaza: PlazaPlan; env: Env; cam: MutableRefObject<Cam>; bare?: boolean; night?: boolean }) {
  const t = THEME[env];
  const { w: W, d: D } = plaza;
  return (
    <DimsCtx.Provider value={{ W, D, zf: D / 2 }}>
      <group position={[plaza.cx, 0, plaza.cz]}>
        {!bare && <B p={[0, -0.15, 0]} s={[W, 0.3, D]} c={night ? "#3f6b46" : "#7fc46a"} r={0.45} />}
        {!bare && <B p={[0, -0.6, 0]} s={[W - 0.12, 0.6, D - 0.12]} c="#9a7650" r={0.8} />}
        <Studs x0={-W / 2 + 0.25} x1={W / 2 - 0.25} z0={-D / 2 + 0.25} z1={D / 2 - 0.25} y={bare ? 0.02 : 0.035} color={night ? "#4a7d52" : "#8fd47a"} />
        {plaza.items.map((it) => {
          const x = it.x - plaza.cx;
          const z = it.z - plaza.cz;
          return (
            <group key={it.id} position={[x, 0, z]}>
              {it.id === "agua" ? (
                <Room w={it.w + 1.1} d={it.d + 1.1} accent="#0ea5e9" deck={t.poolRim} cam={cam}>
                  <Pool t={t} env={env} w={it.w - 0.4} d={it.d - 0.4} />
                </Room>
              ) : it.id === "cafe" ? (
                <group scale={it.s}>
                  <Cafe t={t} cam={cam} at={[x, z + 0.01]} />
                </group>
              ) : (
                <Room w={it.w + 1.1} d={it.d + 1.1} accent={ROOM_LOOK[it.id].accent} deck={ROOM_LOOK[it.id].deck} cam={cam}>
                  <group scale={it.s}>{ZONE_ART[it.id]()}</group>
                </Room>
              )}
            </group>
          );
        })}
      </group>
    </DimsCtx.Provider>
  );
}

/* ---------- the app's sign: a screen at the back of its office with its logo (or its name) ---------- */

function useImage(src: string) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!src) return;
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = src;
  }, [src]);
  return src ? img : null;
}

function Sign({ logo, name }: { logo: string; name: string }) {
  const { D } = useDims();
  const img = useImage(logo);
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 512;
    const g = c.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#0b1230";
    g.fillRect(0, 0, 1024, 512);
    if (img && img.width && img.height) {
      const k = Math.min(820 / img.width, 360 / img.height);
      g.drawImage(img, 512 - (img.width * k) / 2, 256 - (img.height * k) / 2, img.width * k, img.height * k);
    } else {
      g.fillStyle = "#ffffff";
      g.font = "700 150px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(name.slice(0, 14), 512, 270, 900);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [img, name]);
  useEffect(() => () => tex?.dispose(), [tex]);
  const z = -D / 2 + 0.32;
  return (
    <group position={[0, 0, z]}>
      {[-1.45, 1.45].map((x) => (
        <B key={x} p={[x, 0.7, -0.02]} s={[0.12, 1.4, 0.12]} c="#1f2430" />
      ))}
      <B p={[0, 1.95, -0.06]} s={[3.5, 1.85, 0.14]} c="#1f2430" />
      {tex && (
        <mesh position={[0, 1.95, 0.02]}>
          <planeGeometry args={[3.3, 1.65]} />
          <meshBasicMaterial map={tex} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

export function Floor({ env, plan, ox, oz, accent, cam, logo = "", name = "", bare = false, night = false }: { bare?: boolean; night?: boolean; env: Env; plan: FloorPlan; ox: number; oz: number; accent: string; cam: MutableRefObject<Cam>; logo?: string; name?: string }) {
  const t = THEME[env];
  const { w: W, d: D } = plan;
  return (
    <DimsCtx.Provider value={{ W, D, zf: plan.zf }}>
      <group position={[ox, 0, oz]}>
        {!bare && <B p={[0, -0.12, 0]} s={[W, 0.3, D]} c={t.base} r={0.45} />}
        {!bare && t.under && <B p={[0, -0.6, 0]} s={[W - 0.12, 0.6, D - 0.12]} c={t.under} r={0.8} />}
        <Studs x0={-W / 2 + 0.25} x1={W / 2 - 0.25} z0={-D / 2 + 0.25} z1={D / 2 - 0.25} y={bare ? 0.02 : 0.035} color={bare ? (night ? "#4a7d52" : "#8fd47a") : t.stud} />
        {plan.areas.length > 1 &&
          plan.areas.map((ap, i) => <B key={ap.id} p={[ap.x0 + ap.w / 2, 0.07, ap.z0 + ap.d / 2 - 0.1]} s={[ap.w + 0.5, 0.1, ap.d]} c={RUGS[i % RUGS.length]} op={0.38} cast={false} />)}
        <Decor env={env} accent={accent} cam={cam} />
        {(logo || name) && <Sign logo={logo} name={name} />}
      </group>
    </DimsCtx.Provider>
  );
}

/** The floors below the one in view, as plain blocks: the tower the floor stands on. Past the third, one tall column. */
export function Tower({ below, t }: { below: FloorPlan[]; t: Theme }) {
  const shown = below.slice(0, 3);
  const rest = below.length - shown.length;
  const last = shown[shown.length - 1];
  return (
    <group>
      {shown.map((p, i) => (
        <B key={p.index} p={[0, -0.3 - FH * (i + 0.5), 0]} s={[p.w - 0.2, FH - 0.12, p.d - 0.2]} c={i % 2 ? t.tower : t.base} r={0.55} />
      ))}
      {rest > 0 && last && <B p={[0, -0.3 - FH * 3 - (FH * rest) / 2 + 0.06, 0]} s={[last.w - 0.2, FH * rest - 0.12, last.d - 0.2]} c={t.tower} r={0.6} />}
    </group>
  );
}
