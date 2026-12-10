"use client";

import { useEffect, useRef, useState } from "react";
import { voiceLevel } from "@/lib/voice-level";
import { ACCESSORIES, useSettings } from "@/lib/settings";
import { shapeMask, shapePath, type Shape } from "@/lib/shapes";

export type BotState = "idle" | "listening" | "thinking" | "speaking";

type Props = {
  state: BotState;
  size?: number;
  /** Eyes follow the pointer. Off for small avatars. */
  interactive?: boolean;
  mood?: "neutral" | "happy" | "ouch";
  className?: string;
  onClick?: () => void;
  label?: string;
  /** Plays the wake-up animation (eyes open, hello waves) on mount. */
  intro?: boolean;
  /** Emoji to wear; defaults to the one chosen in settings */
  accessory?: string;
  /** Silhouette; defaults to the one chosen in settings */
  shape?: Shape;
};

/**
 * The assistant's character. CSS does the drawing; one rAF loop writes a few
 * CSS variables (voice level, gaze, tilt) straight to the DOM, so the
 * animation never triggers React renders.
 */
export function Character({
  state,
  size = 160,
  interactive = true,
  mood = "neutral",
  className = "",
  onClick,
  label = "Asistente",
  intro = false,
  accessory,
  shape: shapeProp,
}: Props) {
  const [settings] = useSettings();
  const shape = shapeProp ?? settings.shape;
  const mask = shapeMask(shape);
  const wear = accessory ?? settings.accessory;
  const acc = ACCESSORIES.find((a) => a.emoji === wear);
  const ref = useRef<HTMLDivElement>(null);
  const [blink, setBlink] = useState(false);
  // the wake-up intro plays once; drop its class afterwards so it never replays
  const [introOn, setIntroOn] = useState(intro);
  useEffect(() => {
    if (!introOn) return;
    const t = setTimeout(() => setIntroOn(false), 2800);
    return () => clearTimeout(t);
  }, [introOn]);
  const [boop, setBoop] = useState(false);

  // Gaze + tilt toward the pointer, and smoothed voice level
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

    const tick = () => {
      idleT += 1;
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
  }, [interactive, size]);

  // Natural blinking at random intervals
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

  const handleClick = () => {
    setBoop(true);
    setTimeout(() => setBoop(false), 520);
    onClick?.();
  };

  return (
    <div
      ref={ref}
      className={`bot ${introOn ? "bot--intro" : ""} ${className}`}
      style={{ "--size": `${size}px`, ...(mask ? { "--shape-mask": mask } : {}) } as React.CSSProperties}
      data-state={state}
      data-shape={shape}
      data-blink={blink}
      data-boop={boop}
      data-mood={mood}
      role={onClick ? "button" : "img"}
      tabIndex={onClick ? 0 : undefined}
      aria-label={label}
      onClick={onClick ? handleClick : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleClick();
              }
            }
          : undefined
      }
    >
      <div className="bot__float">
        <div className="bot__aura" />
        {/* ripples always run; their layer fades in/out so they never cut off */}
        <div className="bot__rings">
          <span className="bot__ring" />
          <span className="bot__ring" />
          <span className="bot__ring" />
        </div>
        {/* reactions (shake, laugh hops) live on their own layer so the idle
            float never restarts */}
        <div className="bot__react">
          <div className="bot__body">
            <div className="bot__mesh" />
            <div className="bot__shine" />
            <div className="bot__face">
              <div className="bot__eyes">
                {[0, 1].map((i) => (
                  <span key={i} className="bot__eye">
                    <i className="eye-pill" />
                    <i className="eye-ouch" />
                    <i className="eye-happy" />
                  </span>
                ))}
                {acc?.spot === "eyes" && (
                  <span key={acc.emoji} className="bot__acc" data-spot="eyes" aria-hidden>
                    {acc.emoji}
                  </span>
                )}
              </div>
              <div className="bot__mouth">
                <span className="bot__smile" />
                <span className="bot__talk" />
              </div>
            </div>
          </div>
          {acc && acc.spot !== "eyes" && (
            <span key={acc.emoji} className="bot__acc" data-spot={acc.spot} aria-hidden>
              {acc.emoji}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Tiny static avatar for message rows and the sidebar: the same face drawn in
 * SVG (eyes + smile), no animation loops.
 */
export function BotAvatar({ size = 28 }: { size?: number }) {
  const [{ shape }] = useSettings();
  const id = `musk-clip-${shape}`;
  const faceY = shape === "gatito" ? 5 : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0 drop-shadow-[0_3px_8px_color-mix(in_oklab,var(--c2)_45%,transparent)]">
      <defs>
        <linearGradient id="musk-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--c1)" }} />
          <stop offset=".5" style={{ stopColor: "var(--c2)" }} />
          <stop offset="1" style={{ stopColor: "var(--c3)" }} />
        </linearGradient>
        <radialGradient id="musk-b" cx=".3" cy=".2" r=".6">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={id} clipPathUnits="objectBoundingBox" transform="scale(0.01)">
          <path d={shapePath(shape)} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect width="64" height="64" fill="url(#musk-a)" />
        <rect width="64" height="64" fill="url(#musk-b)" />
      </g>
      <g transform={`translate(0 ${faceY})`}>
        <rect x="19" y="20" width="7" height="14" rx="3.5" fill="#fff" />
        <rect x="38" y="20" width="7" height="14" rx="3.5" fill="#fff" />
        <path d="M26 41.5c3.5 3.5 8.5 3.5 12 0" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
}
