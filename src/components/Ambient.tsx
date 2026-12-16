"use client";

import dynamic from "next/dynamic";
import { useAmbientVibe } from "@/lib/ambient";
import { useSettings } from "@/lib/settings";

const LiquidBackdrop = dynamic(() => import("./LiquidBackdrop"), { ssr: false });

/** The app's background: a pool of liquid in the brand colors (CSS gradients until WebGL starts). */
export function Ambient() {
  const vibe = useAmbientVibe();
  const [s] = useSettings();
  // "Sin fondo animado": the shader is not even mounted, so it costs nothing
  if (s.ambient === "off") return null;
  return (
    <div className="ambient ambient--liquid" aria-hidden>
      <LiquidBackdrop vibe={vibe} className="ambient__gl" />
    </div>
  );
}
