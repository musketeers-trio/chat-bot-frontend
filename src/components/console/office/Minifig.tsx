"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Look } from "@/lib/assistants";
import { B, Ba, Cy, mat } from "./bricks";

/** The assistant's body, built from blocks. Shared by the office and by the preview in the hire form. */

export function useBadge(initial: string, color: string) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const g = c.getContext("2d");
    if (g) {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, 96, 96);
      g.fillStyle = color;
      g.font = "700 64px system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(initial || "•", 48, 52);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [initial, color]);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

export const INK = "#1c1917";
export const shade = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, "0")).join("")}`;
export const turnTo = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);

/** Chest, by clothes: a plain tee, a blazer with a tie, a hoodie, overalls or a lab coat. */
export function Torso({ L, badge }: { L: Look; badge: THREE.Texture }) {
  const tie = L.shirt.toLowerCase() === "#e11d48" ? "#1951fc" : "#e11d48";
  const b = { camiseta: { x: 0, y: 0.86, z: 0.136, s: 0.15 }, saco: { x: 0.12, y: 0.92, z: 0.136, s: 0.1 }, buzo: { x: 0, y: 0.78, z: 0.166, s: 0.13 }, overol: { x: 0, y: 0.8, z: 0.166, s: 0.14 }, bata: { x: 0.11, y: 0.9, z: 0.146, s: 0.1 } }[L.shirtStyle];
  const body = L.shirtStyle === "bata" ? "#f8fafc" : L.shirt;
  return (
    <group>
      <B p={[0, 0.83, 0]} s={L.shirtStyle === "buzo" ? [0.46, 0.42, 0.3] : [0.42, 0.42, 0.26]} c={body} />
      {L.shirtStyle === "saco" && (
        <>
          <B p={[0, 0.84, 0.134]} s={[0.13, 0.4, 0.01]} c="#f8fafc" cast={false} />
          <B p={[0, 0.8, 0.142]} s={[0.05, 0.28, 0.01]} c={tie} cast={false} />
          <B p={[-0.1, 0.9, 0.138]} s={[0.07, 0.3, 0.01]} c={shade(L.shirt, 0.75)} cast={false} />
        </>
      )}
      {L.shirtStyle === "buzo" && (
        <>
          <B p={[0, 0.7, 0.16]} s={[0.26, 0.12, 0.02]} c={shade(L.shirt, 0.8)} cast={false} />
          <B p={[0, 1.0, -0.15]} s={[0.3, 0.14, 0.1]} c={shade(L.shirt, 0.85)} />
        </>
      )}
      {L.shirtStyle === "overol" && (
        <>
          <B p={[0, 0.76, 0.136]} s={[0.26, 0.3, 0.015]} c={L.pants} cast={false} />
          {[-0.09, 0.09].map((sx) => (
            <B key={sx} p={[sx, 0.96, 0.136]} s={[0.05, 0.16, 0.015]} c={L.pants} cast={false} />
          ))}
        </>
      )}
      {L.shirtStyle === "bata" && (
        <>
          <B p={[0, 0.54, 0]} s={[0.46, 0.2, 0.3]} c="#f8fafc" />
          <B p={[0, 1.0, 0.1]} s={[0.16, 0.06, 0.06]} c={L.shirt} cast={false} />
        </>
      )}
      {L.logo && (
        <mesh position={[b.x, b.y, b.z]}>
          <planeGeometry args={[b.s, b.s]} />
          <meshBasicMaterial map={badge} />
        </mesh>
      )}
    </group>
  );
}

export function Hair({ style, c }: { style: Look["hairStyle"]; c: string }) {
  const top = (
    <>
      <Cy p={[0, 1.31, -0.01]} r={0.186} h={0.12} c={c} seg={24} rough={0.55} />
      <B p={[0, 1.2, -0.15]} s={[0.36, 0.26, 0.06]} c={c} r={0.55} />
    </>
  );
  switch (style) {
    case "corto":
      return (
        <>
          {top}
          <Cy p={[0, 1.395, 0]} r={0.06} h={0.05} c={c} seg={12} />
        </>
      );
    case "largo":
      return (
        <>
          {top}
          <B p={[0, 1.02, -0.16]} s={[0.4, 0.58, 0.07]} c={c} r={0.55} />
          {[-0.19, 0.19].map((sx) => (
            <B key={sx} p={[sx, 1.12, -0.04]} s={[0.05, 0.36, 0.3]} c={c} r={0.55} />
          ))}
        </>
      );
    case "afro":
      return <Ba p={[0, 1.31, -0.02]} r={0.29} c={c} sy={0.92} />;
    case "mohicano":
      return <B p={[0, 1.4, 0]} s={[0.07, 0.17, 0.36]} c={c} r={0.55} />;
    case "mono":
      return (
        <>
          {top}
          <Ba p={[0, 1.46, -0.05]} r={0.1} c={c} />
        </>
      );
    case "coletas":
      return (
        <>
          {top}
          {[-0.22, 0.22].map((sx) => (
            <group key={sx}>
              <B p={[sx, 1.12, -0.05]} s={[0.07, 0.3, 0.07]} c={c} />
              <Ba p={[sx, 0.94, -0.05]} r={0.075} c={c} />
            </group>
          ))}
        </>
      );
    case "calvo":
      return null;
  }
}

export function HatPiece({ hat, shirt, lift }: { hat: Look["hat"]; shirt: string; lift: number }) {
  if (hat === "none") return null;
  return (
    <group position={[0, lift, 0]}>
      {hat === "gorra" && (
        <>
          <Cy p={[0, 0, 0]} r={0.2} h={0.1} c={shirt} seg={24} rough={0.5} />
          <B p={[0, -0.04, 0.2]} s={[0.24, 0.02, 0.16]} c={shirt} r={0.5} />
        </>
      )}
      {hat === "sombrero" && (
        <>
          <Cy p={[0, -0.03, 0]} r={0.34} h={0.03} c="#d9b44a" seg={28} rough={0.7} />
          <Cy p={[0, 0.08, 0]} r={0.17} h={0.2} c="#d9b44a" seg={24} rough={0.7} />
          <Cy p={[0, 0.02, 0]} r={0.175} h={0.05} c="#b4421a" seg={24} />
        </>
      )}
      {hat === "corona" && (
        <>
          <Cy p={[0, 0, 0]} r={0.17} h={0.1} c="#f5c518" seg={20} glow />
          {[0, 1, 2, 3, 4].map((k) => (
            <B key={k} p={[Math.cos(k * 1.2566) * 0.15, 0.09, Math.sin(k * 1.2566) * 0.15]} s={[0.06, 0.1, 0.06]} c="#f5c518" glow />
          ))}
        </>
      )}
      {hat === "antenas" &&
        [-0.07, 0.07].map((ax) => (
          <group key={ax}>
            <Cy p={[ax * 1.6, 0.14, 0]} r={0.012} h={0.3} c="#94a3b8" seg={8} rot={[0, 0, -ax * 2.4]} />
            <Ba p={[ax * 2.5, 0.3, 0]} r={0.045} c="#4ade80" glow />
          </group>
        ))}
    </group>
  );
}


export function LegsSit({ pants }: { pants: string }) {
  return (
    <>
      {[-0.1, 0.1].map((lx) => (
        <group key={lx}>
          <B p={[lx, 0.52, 0.13]} s={[0.16, 0.13, 0.36]} c={pants} />
          <B p={[lx, 0.27, 0.29]} s={[0.15, 0.32, 0.15]} c={pants} />
          <B p={[lx, 0.09, 0.33]} s={[0.16, 0.07, 0.22]} c={INK} />
        </group>
      ))}
    </>
  );
}

export function LegsStand({ pants }: { pants: string }) {
  return (
    <>
      {[-0.1, 0.1].map((lx) => (
        <group key={lx}>
          <B p={[lx, 0.31, 0]} s={[0.16, 0.62, 0.16]} c={pants} />
          <B p={[lx, 0.035, 0.03]} s={[0.17, 0.07, 0.24]} c={INK} />
        </group>
      ))}
    </>
  );
}

export const sleeveOf = (L: Look) => (L.shirtStyle === "bata" ? "#f8fafc" : L.shirt);

export function ArmsSit({ L }: { L: Look }) {
  return (
    <>
      {[-0.265, 0.265].map((ax) => (
        <group key={ax}>
          <B p={[ax, 0.8, 0.06]} s={[0.11, 0.36, 0.11]} c={sleeveOf(L)} rot={[-0.5, 0, 0]} />
          <Cy p={[ax, 0.67, 0.2]} r={0.05} h={0.1} c={L.skin} seg={12} rough={0.5} />
        </group>
      ))}
    </>
  );
}

export function ArmsStand({ L }: { L: Look }) {
  return (
    <>
      {[-0.265, 0.265].map((ax) => (
        <group key={ax}>
          <B p={[ax, 0.78, 0]} s={[0.11, 0.38, 0.11]} c={sleeveOf(L)} />
          <Cy p={[ax, 0.55, 0.01]} r={0.05} h={0.1} c={L.skin} seg={12} rough={0.5} />
        </group>
      ))}
    </>
  );
}

export function Cup() {
  return (
    <group position={[0.265, 0.6, 0.12]}>
      <Cy p={[0, 0, 0]} r={0.06} r2={0.045} h={0.1} c="#ffffff" seg={12} />
      <Cy p={[0, 0.045, 0]} r={0.05} h={0.015} c="#7c4a21" seg={12} cast={false} />
    </group>
  );
}

export function Scarf() {
  return (
    <group>
      <Cy p={[0, 1.04, 0]} r={0.21} h={0.1} c="#ef4444" seg={20} />
      <B p={[0.1, 0.9, 0.15]} s={[0.1, 0.3, 0.05]} c="#ef4444" />
      <B p={[0.1, 0.86, 0.15]} s={[0.1, 0.04, 0.052]} c="#f8fafc" cast={false} />
    </group>
  );
}

/** Head: face, hair, glasses, headphones and hat. */
export function Face({ L }: { L: Look }) {
  const lift = L.hairStyle === "afro" ? 1.54 : L.hairStyle === "mohicano" ? 1.42 : 1.36;
  return (
    <>
      <Cy p={[0, 1.2, 0]} r={0.17} h={0.27} c={L.skin} seg={24} rough={0.5} />
      {[-0.06, 0.06].map((ex) => (
        <mesh key={ex} position={[ex, 1.22, 0.168]}>
          <sphereGeometry args={[0.02, 10, 8]} />
          <meshBasicMaterial color={INK} />
        </mesh>
      ))}
      <mesh position={[0, 1.15, 0.169]}>
        <boxGeometry args={[0.08, 0.014, 0.01]} />
        <meshBasicMaterial color={INK} />
      </mesh>
      <Hair style={L.hairStyle} c={L.hair} />
      {L.eyes === "gafas" && (
        <group position={[0, 1.22, 0.172]}>
          {[-0.065, 0.065].map((gx) => (
            <mesh key={gx} position={[gx, 0, 0]}>
              <torusGeometry args={[0.05, 0.009, 8, 20]} />
              <meshBasicMaterial color={INK} />
            </mesh>
          ))}
          <mesh>
            <boxGeometry args={[0.03, 0.01, 0.01]} />
            <meshBasicMaterial color={INK} />
          </mesh>
        </group>
      )}
      {L.eyes === "sol" && (
        <group position={[0, 1.225, 0.175]}>
          {[-0.065, 0.065].map((gx) => (
            <mesh key={gx} position={[gx, 0, 0]}>
              <boxGeometry args={[0.1, 0.065, 0.015]} />
              <meshStandardMaterial color="#0f172a" roughness={0.2} />
            </mesh>
          ))}
          <mesh>
            <boxGeometry args={[0.04, 0.012, 0.012]} />
            <meshBasicMaterial color={INK} />
          </mesh>
        </group>
      )}
      {L.headset && (
        <group position={[0, 1.22, 0]}>
          <mesh>
            <torusGeometry args={[0.2, 0.014, 8, 28, Math.PI]} />
            {mat(INK, 0.5)}
          </mesh>
          {[-0.2, 0.2].map((hx) => (
            <mesh key={hx} position={[hx, -0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.06, 0.06, 0.06, 14]} />
              {mat(INK, 0.5)}
            </mesh>
          ))}
        </group>
      )}
      <HatPiece hat={L.hat} shirt={L.shirt} lift={lift} />
    </>
  );
}

/** The whole figure, standing: what the hire form and the side card show while you choose its look. */
export function Figure({ L, initial }: { L: Look; initial: string }) {
  const badge = useBadge(initial, L.shirt);
  return (
    <group>
      <LegsStand pants={L.pants} />
      <Torso L={L} badge={badge} />
      <ArmsStand L={L} />
      {L.scarf && <Scarf />}
      <Face L={L} />
    </group>
  );
}
