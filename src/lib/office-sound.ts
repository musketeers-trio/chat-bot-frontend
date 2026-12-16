"use client";

import { useSyncExternalStore } from "react";

/**
 * The soft chime that plays when an assistant needs something from you.
 * Made with the browser's own audio (no file to load). The person can mute it; the choice is kept in this browser.
 */
const KEY = "cb.office.sound";
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;

const readOn = () => {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
};

export function useSoundOn(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readOn,
    () => true,
  );
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* kept only until the page closes */
  }
  listeners.forEach((l) => l());
}

/** Two bright notes going up, like a small bell. Silent when muted, when the browser has not allowed sound yet, or on reduced-motion settings it still plays (sound is not motion). */
export function playChime() {
  if (!readOn() || typeof window === "undefined") return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    if (ctx.state !== "running") return;
    const t0 = ctx.currentTime + 0.02;
    [
      [880, 0],
      [1318.5, 0.13],
    ].forEach(([f, d]) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + d + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.7);
      o.connect(g).connect(ctx!.destination);
      o.start(t0 + d);
      o.stop(t0 + d + 0.75);
    });
  } catch {
    /* no sound is better than an error */
  }
}
