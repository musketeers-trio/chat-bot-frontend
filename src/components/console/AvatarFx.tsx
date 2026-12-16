"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { voiceLevel } from "@/lib/voice-level";
import { useBotMotion } from "@/components/character/motion";
import type { Anim, EmotionId, FrameId } from "@/lib/avatars";
import "./avatar-fx.css";

const star = (x: number, y: number, r: number) => `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`;

/** Small drawings around the avatar, in a 100 x 100 box that scales with it. */
function Over({ e }: { e: EmotionId }) {
  switch (e) {
    case "feliz":
      return (
        <>
          <path className="tw" d={star(86, 16, 9)} fill="#fbbf24" />
          <path className="tw" d={star(12, 28, 6)} fill="#fcd34d" />
          <path className="tw" d={star(92, 52, 5)} fill="#fde68a" />
        </>
      );
    case "sorprendido":
      return (
        <>
          <rect x="82" y="2" width="7" height="22" rx="3.5" fill="#f59e0b" />
          <circle cx="85.5" cy="32" r="4" fill="#f59e0b" />
          <path d="M14 22l-8-5M10 36H0M16 10L12 3" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" fill="none" />
        </>
      );
    case "pensativo":
      return (
        <>
          <circle cx="70" cy="30" r="3" fill="#cbd5e1" />
          <circle cx="77" cy="20" r="4.5" fill="#cbd5e1" />
          <ellipse cx="86" cy="8" rx="13" ry="9" fill="#e2e8f0" stroke="#cbd5e1" strokeWidth="1.5" />
          <circle cx="80" cy="8" r="1.8" fill="#64748b" />
          <circle cx="86" cy="8" r="1.8" fill="#64748b" />
          <circle cx="92" cy="8" r="1.8" fill="#64748b" />
        </>
      );
    case "triste":
      return <path className="tear" d="M72 50q-6 9-6 13a6 6 0 0 0 12 0q0-4-6-13Z" fill="#60a5fa" stroke="#3b82f6" strokeWidth="1" />;
    case "molesto":
      return <path d="M74 10q5 4 0 9M92 10q-5 4 0 9M76 8q8 5 16 0M76 21q8-5 16 0" stroke="#ef4444" strokeWidth="2.8" strokeLinecap="round" fill="none" />;
    default:
      return null;
  }
}

/** An uploaded image dressed for an emotion: color, motion and small details, never a new drawing. */
export function FxFace({ src, emotion, size, frames }: { src: string; emotion: EmotionId; size: number; frames?: Anim }) {
  return (
    <span className="avfx" data-e={emotion} style={{ width: size, height: size }}>
      {frames ? (
        <span className="avfx__img">
          <FrameStack src={src} frames={frames} />
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- a small data URL the company uploaded
        <img className="avfx__img" src={src} alt="" draggable={false} />
      )}
      <svg className="avfx__over" viewBox="0 0 100 100" aria-hidden>
        <Over e={emotion} />
      </svg>
    </span>
  );
}

/**
 * Gives a still picture a body: it breathes, turns toward the pointer, drifts its gaze when nobody
 * is moving it, and bounces and stretches with the voice level while it talks. Same motion engine
 * as Maker, so every avatar feels alive. The picture itself is never redrawn.
 */
export function LiveFace({ emotion, size, interactive = true, children }: { emotion: EmotionId; size: number; interactive?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useBotMotion(ref, interactive, size);
  return (
    <span ref={ref} className="live" data-e={emotion} style={{ width: size, height: size }}>
      <span className="live__body">
        <span className="live__breathe">{children}</span>
      </span>
    </span>
  );
}

/**
 * The base picture plus its talking frames, stacked. Each animation frame reads the voice level
 * and the vowel shape (the same numbers that move Maker's mouth) and shows the matching frame:
 * wide mouth for loud or open vowels, round for o/u, closed between syllables, and now and then a
 * blink. No React renders: only opacity changes. Silent, it shows the original picture.
 */
export function FrameStack({ src, frames, plain = false }: { src: string; frames: Anim; plain?: boolean }) {
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const imgs = new Map<FrameId | "base", HTMLElement>();
    el.querySelectorAll<HTMLElement>("[data-f]").forEach((n) => imgs.set(n.dataset.f as FrameId | "base", n));
    let shown: FrameId | "base" = "base";
    let since = 0;
    let lv = 0;
    let blinkUntil = 0;
    let nextBlink = performance.now() + 2500;
    let raf = 0;
    const show = (f: FrameId | "base", now: number) => {
      if (f === shown) return;
      imgs.get(shown)?.style.setProperty("opacity", "0");
      imgs.get(f)?.style.setProperty("opacity", "1");
      shown = f;
      since = now;
    };
    const pick = (now: number): FrameId | "base" => {
      const open = frames.open ? "open" : frames.round ? "round" : null;
      if (lv > 0.1 && open) {
        const wide = lv > 0.55 || voiceLevel.getShape() >= 0.45;
        return wide ? open : frames.round ? "round" : open;
      }
      if (lv > 0.04 && frames.closed) return "closed";
      if (now >= blinkUntil && now >= nextBlink && frames.blink) {
        blinkUntil = now + 140;
        nextBlink = now + 2400 + Math.random() * 3200;
      }
      return now < blinkUntil && frames.blink ? "blink" : "base";
    };
    const tick = (now: number) => {
      const v = voiceLevel.get();
      lv += (v - lv) * (v > lv ? 0.6 : 0.35);
      const next = pick(now);
      // keep a frame for a moment so a fast flicker never reads as a glitch
      if (next === shown || now - since > 60) show(next, now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [frames]);

  const layer = "absolute inset-0 size-full object-contain select-none";
  return (
    <span ref={box} className={plain ? "relative block size-full" : "relative block size-full"}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small data URLs the company uploaded */}
      <img data-f="base" className={layer} src={src} alt="" draggable={false} style={{ opacity: 1 }} />
      {(Object.keys(frames) as FrameId[]).map((f) => (
        // eslint-disable-next-line @next/next/no-img-element -- small data URLs the company uploaded
        <img key={f} data-f={f} className={layer} src={frames[f]} alt="" draggable={false} style={{ opacity: 0 }} />
      ))}
    </span>
  );
}
