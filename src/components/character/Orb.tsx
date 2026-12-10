"use client";

import { useEffect, useRef, useState } from "react";
import type { Costume } from "@/lib/costumes";
import { useSeason } from "@/lib/season";
import { useBlink, useBotMotion } from "./motion";
import type { BotState } from "./Character";

type Props = {
  state: BotState;
  size?: number;
  interactive?: boolean;
  mood?: "neutral" | "happy" | "ouch";
  className?: string;
  onClick?: () => void;
  label?: string;
  intro?: boolean;
  costume: Costume;
  /** Look at a fixed point instead of drifting (-1..1 on each axis) */
  gaze?: [number, number] | null;
};

/**
 * "Orbe": a soft, blurred glass ball with a dark visor and glowing eyes,
 * inspired by toy-like AI companions. Same states and motion as the classic
 * character; costumes swap its whole look with a squash-and-sparkle change.
 */
export function Orb({
  state,
  size = 160,
  interactive = true,
  mood = "neutral",
  className = "",
  onClick,
  label = "Asistente",
  intro = false,
  costume,
  gaze = null,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const gazeRef = useRef<[number, number] | null>(null);
  useEffect(() => {
    gazeRef.current = gaze;
  }, [gaze]);
  useBotMotion(ref, interactive, size, gazeRef);
  const blink = useBlink();
  const season = useSeason();
  const [boop, setBoop] = useState(false);
  const [introOn, setIntroOn] = useState(intro);
  useEffect(() => {
    if (!introOn) return;
    const t = setTimeout(() => setIntroOn(false), 2400);
    return () => clearTimeout(t);
  }, [introOn]);

  // Costume change: squash + flash, and swap the look at the smallest point
  const [shown, setShown] = useState(costume);
  const [swap, setSwap] = useState(0);
  useEffect(() => {
    if (costume === shown) return;
    const start = setTimeout(() => setSwap(Date.now()), 0);
    const change = setTimeout(() => setShown(costume), 210);
    const end = setTimeout(() => setSwap(0), 720);
    return () => {
      clearTimeout(start);
      clearTimeout(change);
      clearTimeout(end);
    };
  }, [costume, shown]);

  const handleClick = () => {
    setBoop(true);
    setTimeout(() => setBoop(false), 520);
    onClick?.();
  };

  return (
    <div
      ref={ref}
      className={`orb ${introOn ? "orb--intro" : ""} ${className}`}
      style={{ "--size": `${size}px` } as React.CSSProperties}
      data-state={state}
      data-mood={mood}
      data-costume={shown}
      data-blink={blink}
      data-boop={boop}
      data-swap={swap ? "true" : undefined}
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
      <div className="orb__float">
        <div className="orb__halo" />
        <div className="orb__rings">
          <span />
          <span />
          <span />
        </div>
        <div className="orb__reflection" />
        <div className="orb__react">
          <div key={`b-${shown}`} className="orb__decor orb__decor--back" aria-hidden>
            <BackDecor costume={shown} />
          </div>
          <div className="orb__body">
            <div className="orb__ball" />
            <div className="orb__sheen" />
            <div className="orb__visor">
              <div className="orb__eyes">
                {[0, 1].map((i) => (
                  <span key={i} className="orb__eye">
                    <i className="oe-pill" />
                    <svg className="oe-star" viewBox="0 0 24 24">
                      <path d="M12 1.8c.5 0 .9.3 1.1.8l2.2 5.4 5.8.5c1 .1 1.4 1.3.6 1.9l-4.4 3.8 1.3 5.7c.2 1-.8 1.7-1.7 1.2L12 18l-4.9 3.1c-.9.5-1.9-.2-1.7-1.2l1.3-5.7-4.4-3.8c-.8-.6-.4-1.8.6-1.9l5.8-.5 2.2-5.4c.2-.5.6-.8 1.1-.8Z" />
                    </svg>
                    <svg className="oe-arc" viewBox="0 0 24 14">
                      <path d="M3 12a9 9 0 0 1 18 0" />
                    </svg>
                    <svg className="oe-ouch" viewBox="0 0 24 24">
                      <path d={i === 0 ? "M6 4l12 8-12 8" : "M18 4 6 12l12 8"} />
                    </svg>
                  </span>
                ))}
              </div>
              <div className="orb__mouth">
                <span className="om-smile" />
                <span className="om-talk" />
              </div>
              <div className="orb__glare" />
            </div>
          </div>
          <div key={`f-${shown}`} className="orb__decor orb__decor--front" aria-hidden>
            <FrontDecor costume={shown} />
            {season === "navidad" && BARE_HEAD.has(shown) && <SantaHat />}
          </div>
          <div className="orb__flash" />
        </div>
      </div>
    </div>
  );
}

/** Costumes with nothing on the head can wear the seasonal hat */
const BARE_HEAD = new Set<Costume>(["burbuja", "heroe", "dino"]);

function SantaHat() {
  return (
    <span className="od-santa">
      <svg viewBox="0 0 90 70">
        <defs>
          <linearGradient id="orb-santa" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff5a5f" />
            <stop offset="1" stopColor="#b5121b" />
          </linearGradient>
        </defs>
        <path d="M14 50C20 26 38 8 60 8c10 0 18 6 22 16-6-3-12-3-16 1 6 6 8 15 6 25H14Z" fill="url(#orb-santa)" />
        <path d="M60 8c10 0 18 6 22 16-5-2-9-2-12 0" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2" />
        <rect x="6" y="46" width="76" height="16" rx="8" fill="#fbfbff" />
        <rect x="6" y="46" width="76" height="6" rx="3" fill="#fff" opacity=".9" />
        <circle cx="80" cy="26" r="8" fill="#fff" />
      </svg>
    </span>
  );
}

/** Pieces behind the body (cape, plates, hats that sit behind) */
function BackDecor({ costume }: { costume: Costume }) {
  switch (costume) {
    case "heroe":
      return (
        <span className="od-cape">
          <svg viewBox="0 0 100 90" preserveAspectRatio="none">
            <defs>
              <linearGradient id="orb-cape" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ff9a7a" />
                <stop offset="1" stopColor="#e0475c" />
              </linearGradient>
            </defs>
            <path d="M30 2h40c10 18 22 50 28 84-9-5-17-5-24 1-8-6-16-6-24-1-8-5-16-5-24 1-7-6-15-6-24-1C8 52 20 20 30 2Z" fill="url(#orb-cape)" />
          </svg>
        </span>
      );
    case "hechicera":
      return <span className="od-rune" />;
    case "dino":
      return (
        <span className="od-plates">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} />
          ))}
        </span>
      );
    default:
      return null;
  }
}

/** Pieces in front of the body (mask, hats, scarf, helmet) */
function FrontDecor({ costume }: { costume: Costume }) {
  switch (costume) {
    case "heroe":
      return (
        <span className="od-badge">
          <svg viewBox="0 0 24 24">
            <path d="M12 3.5 14.4 9l5.9.5-4.5 3.9 1.4 5.8L12 16.1l-5.2 3.1 1.4-5.8L3.7 9.5 9.6 9 12 3.5Z" />
          </svg>
        </span>
      );
    case "dino":
      return (
        <>
          <span className="od-blush" data-side="l" />
          <span className="od-blush" data-side="r" />
        </>
      );
    case "mago":
      return (
        <>
          <span className="od-wizard">
            <svg viewBox="0 0 80 70">
              <defs>
                <linearGradient id="orb-wiz" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#8f6bff" />
                  <stop offset="1" stopColor="#3a1f9a" />
                </linearGradient>
              </defs>
              <path d="M44 2c-6 10-16 30-22 52h36C54 36 50 18 56 8c-4-2-8-4-12-6Z" fill="url(#orb-wiz)" />
              <ellipse cx="40" cy="58" rx="38" ry="9" fill="#4a2bb8" />
              <ellipse cx="40" cy="56" rx="34" ry="5" fill="#6d4ae6" />
              <path d="M38 22l1.6 3.4 3.7.4-2.8 2.5.8 3.7-3.3-1.9-3.3 1.9.8-3.7-2.8-2.5 3.7-.4L38 22Z" fill="#ffe7a3" />
              <circle cx="46" cy="40" r="1.8" fill="#ffe7a3" />
              <circle cx="31" cy="44" r="1.3" fill="#fff" />
            </svg>
          </span>
          <span className="od-sparkles">
            <i />
            <i />
            <i />
          </span>
        </>
      );
    case "chef":
      return (
        <>
          <span className="od-toque">
            <svg viewBox="0 0 70 56">
              <path d="M14 34c-9 0-13-8-10-14 3-7 11-8 15-5 1-8 8-13 16-13s15 5 16 13c4-3 12-2 15 5 3 6-1 14-10 14v6H14v-6Z" fill="#fff" />
              <rect x="14" y="40" width="42" height="13" rx="3" fill="#f3f1ee" />
              <path d="M28 40v13M42 40v13" stroke="#e2ded8" strokeWidth="1.5" />
            </svg>
          </span>
          <span className="od-scarf">
            <svg viewBox="0 0 60 30">
              <path d="M4 4c16 6 36 6 52 0l-6 10c-6 3-14 4-20 4S16 17 10 14L4 4Z" fill="#ff6b4a" />
              <path d="M26 16l-6 13 10-5 10 5-6-13" fill="#ff8a6b" />
              <circle cx="30" cy="16" r="4" fill="#e8502f" />
            </svg>
          </span>
        </>
      );
    case "sombra":
      return (
        <>
          <span className="od-hood">
            <svg viewBox="0 0 100 100">
              <defs>
                <linearGradient id="orb-hood" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#57478c" />
                  <stop offset="1" stopColor="#1c1630" />
                </linearGradient>
              </defs>
              <path
                fillRule="evenodd"
                d="M50 1C68 7 86 22 93 44c5 16 3 32-4 44-4-8-8-14-12-18 4-6 6-12 6-18 0-16-15-28-33-28S17 36 17 52c0 6 2 12 6 18-4 4-8 10-12 18C4 76 2 60 7 44 14 22 32 7 50 1Z"
                fill="url(#orb-hood)"
              />
              <path d="M23 70c-4-6-6-12-6-18 0-16 15-28 33-28s33 12 33 28c0 6-2 12-6 18" fill="none" stroke="#b9a0ff" strokeOpacity=".5" strokeWidth="1.4" />
            </svg>
          </span>
          <span className="od-smoke">
            <i />
            <i />
            <i />
          </span>
        </>
      );
    case "hechicera":
      return (
        <>
          <span className="od-moon">
            <svg viewBox="0 0 40 40">
              <defs>
                <linearGradient id="orb-moon" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#ffffff" />
                  <stop offset="1" stopColor="#bfe9ff" />
                </linearGradient>
              </defs>
              <path d="M27 4a16 16 0 1 0 9 26A13 13 0 1 1 27 4Z" fill="url(#orb-moon)" />
            </svg>
          </span>
          <span className="od-crystals">
            <i />
            <i />
            <i />
          </span>
        </>
      );
    case "buzo":
      return (
        <>
          <span className="od-helmet" />
          <span className="od-collar" />
          <span className="od-bubbles">
            <i />
            <i />
            <i />
          </span>
        </>
      );
    default:
      return null;
  }
}

/** Small static orb for message rows and the sidebar */
export function OrbAvatar({ size = 28, costume }: { size?: number; costume: Costume }) {
  const body: Record<Costume, [string, string, string]> = {
    burbuja: ["#ffd0e6", "#9fdcff", "#a78bfa"],
    heroe: ["#8e9bff", "#3a44c4", "#161a66"],
    dino: ["#c8f7a8", "#5fcf6b", "#2f8f4e"],
    mago: ["#a58bff", "#4b2fb0", "#1d1250"],
    chef: ["#fffaf2", "#ffe0c2", "#f2b58a"],
    buzo: ["#d9fdff", "#5ed6f0", "#2b7fd1"],
    sombra: ["#6a6188", "#221d36", "#0a0912"],
    hechicera: ["#f2fffd", "#7fe3d8", "#2a8f9e"],
  };
  const eye: Record<Costume, string> = {
    burbuja: "#ffffff",
    heroe: "#ffffff",
    dino: "#f7ff9e",
    mago: "#ffe7a3",
    chef: "#ffffff",
    buzo: "#ffffff",
    sombra: "#ff8a3d",
    hechicera: "#ff8ad8",
  };
  const visor: Record<Costume, string> = {
    burbuja: "#2b2f63",
    heroe: "url(#oa-iris)",
    dino: "#173d22",
    mago: "#140b38",
    chef: "#4a2a1a",
    buzo: "#0f3557",
    sombra: "#07050c",
    hechicera: "#062a33",
  };
  const [a, b, c] = body[costume];
  const id = `oa-${costume}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0 drop-shadow-[0_3px_8px_rgba(80,70,200,.35)]">
      <defs>
        <radialGradient id={id} cx=".35" cy=".3" r=".75">
          <stop offset="0" stopColor={a} />
          <stop offset=".55" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </radialGradient>
        <linearGradient id="oa-iris" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#19e3c2" />
          <stop offset="1" stopColor="#0a8f8a" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="33" r="28" fill={`url(#${id})`} />
      {visor[costume] !== "none" && <rect x="12" y="22" width="40" height="20" rx="10" fill={visor[costume]} />}
      <rect x="22" y="26" width="5" height="10" rx="2.5" fill={eye[costume]} />
      <rect x="37" y="26" width="5" height="10" rx="2.5" fill={eye[costume]} />
    </svg>
  );
}
