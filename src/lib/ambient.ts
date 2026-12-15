"use client";

import { useSyncExternalStore } from "react";
import type { Vibe } from "@/components/LiquidBackdrop";

/** The app backdrop's mood, set by whatever screen is in front (the chat stirs it while thinking). */
let vibe: Vibe = "idle";
const subs = new Set<() => void>();

export function setAmbientVibe(next: Vibe) {
  if (next === vibe) return;
  vibe = next;
  subs.forEach((f) => f());
}

export function useAmbientVibe() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => vibe,
    () => "idle" as Vibe,
  );
}
