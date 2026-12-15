"use client";

import dynamic from "next/dynamic";
import { useAmbientVibe } from "@/lib/ambient";

const LiquidBackdrop = dynamic(() => import("./LiquidBackdrop"), { ssr: false });

/** The app's background: a pool of liquid in the brand colors (CSS gradients until WebGL starts). */
export function Ambient() {
  const vibe = useAmbientVibe();
  return (
    <div className="ambient ambient--liquid" aria-hidden>
      <LiquidBackdrop vibe={vibe} className="ambient__gl" />
    </div>
  );
}
