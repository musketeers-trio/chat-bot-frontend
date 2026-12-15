"use client";

import { OrthographicCamera } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useRef, useState } from "react";
import type * as THREE from "three";
import type { Look } from "@/lib/assistants";
import { Figure } from "./Minifig";

class Spin {
  a = 0.5;
  add(d: number) {
    this.a += d;
  }
}

/** The assistant as it will look in the office: it turns slowly, and you can turn it by hand. */
function Turntable({ look, initial, reduced, spin }: { look: Look; initial: string; reduced: boolean; spin: Spin }) {
  const g = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!g.current) return;
    if (!reduced) spin.add(Math.min(dt, 0.05) * 0.5);
    g.current.rotation.y = spin.a;
  });
  return (
    <group ref={g} position={[0, -0.05, 0]} scale={1.15}>
      <Figure L={look} initial={initial} />
    </group>
  );
}

export default function CharacterPreview({ look, initial, reduced }: { look: Look; initial: string; reduced: boolean }) {
  const [spin] = useState(() => new Spin());
  const drag = useRef<number | null>(null);
  return (
    <Canvas
      orthographic
      dpr={[1, 1.75]}
      frameloop={reduced ? "demand" : "always"}
      gl={{ alpha: true, antialias: true }}
      style={{ touchAction: "pan-y", cursor: "grab" }}
      onPointerDown={(e) => (drag.current = e.clientX)}
      onPointerMove={(e) => {
        if (drag.current === null) return;
        spin.add((e.clientX - drag.current) * 0.012);
        drag.current = e.clientX;
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerLeave={() => (drag.current = null)}
    >
      <OrthographicCamera makeDefault position={[0, 1.1, 6]} zoom={125} near={0.1} far={30} onUpdate={(c) => c.lookAt(0, 0.78, 0)} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[3, 6, 5]} intensity={1.6} />
      <Turntable look={look} initial={initial} reduced={reduced} spin={spin} />
    </Canvas>
  );
}
