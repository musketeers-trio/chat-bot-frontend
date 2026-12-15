"use client";

import { useEffect, useState, type RefObject } from "react";
import { voiceLevel } from "@/lib/voice-level";

/**
 * Shared motion for every character: gaze and 3D tilt toward the pointer and
 * the smoothed voice level. One rAF loop writes CSS variables straight to the
 * DOM, so the animation never triggers React renders.
 */
export function useBotMotion(
  ref: RefObject<HTMLElement | null>,
  interactive: boolean,
  size: number,
  /** Optional fixed gaze (-1..1 on each axis), e.g. looking at the field being filled in. */
  gaze?: RefObject<[number, number] | null>,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let px = 0;
    let py = 0;
    let gx = 0;
    let gy = 0;
    let lvl = 0;
    let raf = 0;
    let idleT = 0;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, d / 260);
      px = (dx / d) * reach;
      py = (dy / d) * reach;
      idleT = 0;
    };
    if (interactive) window.addEventListener("pointermove", onMove, { passive: true });

    let hadGaze = false;
    const tick = () => {
      idleT += 1;
      const g = gaze?.current;
      if (g) {
        px = g[0];
        py = g[1];
        idleT = 0;
        hadGaze = true;
      } else if (hadGaze) {
        hadGaze = false;
        if (!interactive) px = py = 0;
      }
      // after ~4s without pointer moves, drift the gaze softly on its own
      if (idleT > 240) {
        px = Math.sin(idleT / 90) * 0.5;
        py = Math.cos(idleT / 130) * 0.25;
      }
      gx += (px - gx) * 0.12;
      gy += (py - gy) * 0.12;
      const target = voiceLevel.get();
      lvl += (target - lvl) * (target > lvl ? 0.55 : 0.38); // quick open, soft close: no flicker
      const s = el.style;
      // face slides toward the pointer, body turns in 3D, the glass shine
      // drifts the other way: together they read as a real turning object
      s.setProperty("--look-x", `${(gx * size * 0.15).toFixed(2)}px`);
      s.setProperty("--look-y", `${(gy * size * 0.11).toFixed(2)}px`);
      s.setProperty("--tilt-y", `${(gx * 28).toFixed(2)}deg`);
      s.setProperty("--tilt-x", `${(-gy * 22).toFixed(2)}deg`);
      s.setProperty("--lean-x", `${(gx * size * 0.04).toFixed(2)}px`);
      s.setProperty("--lean-y", `${(gy * size * 0.03).toFixed(2)}px`);
      s.setProperty("--shine-x", `${(30 - gx * 22).toFixed(1)}%`);
      s.setProperty("--shine-y", `${(18 - gy * 14).toFixed(1)}%`);
      s.setProperty("--eye-squash", (1 - Math.abs(gx) * 0.18).toFixed(3));
      s.setProperty("--level", lvl.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
    };
  }, [ref, interactive, size, gaze]);
}

/** Natural blinking at random intervals */
export function useBlink() {
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(
        () => {
          setBlink(true);
          setTimeout(() => setBlink(false), 130);
          schedule();
        },
        2200 + Math.random() * 3200,
      );
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);
  return blink;
}
