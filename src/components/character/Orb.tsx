"use client";

import { useEffect, useId, useRef, useState } from "react";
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
          <div
            key={`b-${shown}`}
            className="orb__decor orb__decor--back"
            aria-hidden
          >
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
                      <path
                        d={i === 0 ? "M6 4l12 8-12 8" : "M18 4 6 12l12 8"}
                      />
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
          <div
            key={`f-${shown}`}
            className="orb__decor orb__decor--front"
            aria-hidden
          >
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
const BARE_HEAD = new Set<Costume>(["liquido", "burbuja", "heroe", "dino"]);

/* The gel look is a lighting filter drawn over the piece. The plain piece is drawn
   first, so if a device can't render the filter the accessory still shows. */
function Gel({ s, children }: { s?: boolean; children: React.ReactNode }) {
  return (
    <>
      <g>{children}</g>
      <g filter={`url(#musk-gel${s ? "-s" : ""})`}>{children}</g>
    </>
  );
}

/* Liquid costume pieces: every accessory is gel, lit by the shared
   #musk-gel filters (LiquidDefs), and placed in % of the character's box. */
type Box = {
  left?: string;
  right?: string;
  top?: string;
  bottom?: string;
  width: string;
  height: string;
};

function Piece({
  box,
  viewBox,
  children,
  className = "",
  fit = "xMidYMid meet",
}: {
  box: Box;
  viewBox: string;
  children: React.ReactNode;
  className?: string;
  fit?: string;
}) {
  return (
    <span className={`lq ${className}`} style={box}>
      <svg viewBox={viewBox} preserveAspectRatio={fit}>
        {children}
      </svg>
    </span>
  );
}

function SantaHat() {
  // gradient ids are per character: a hidden copy elsewhere must not lend its (unrendered) gradients
  const u = useId().replace(/:/g, "");
  return (
    <Piece
      className="od-santa"
      box={{ left: "4%", top: "-36%", width: "92%", height: "72%" }}
      viewBox="0 0 90 72"
    >
      <defs>
        <linearGradient id={`${u}-santa`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff6b70" />
          <stop offset=".55" stopColor="#e2232f" />
          <stop offset="1" stopColor="#a80f1c" />
        </linearGradient>
        <linearGradient id={`${u}-foam`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e6e9f5" />
        </linearGradient>
      </defs>
      <Gel>
        <path
          d="M14 50C19 27 37 8 59 8c10 0 18 6 22 16-6-3-12-3-16 1 6 6 8 15 6 25H14Z"
          fill={`url(#${u}-santa)`}
        />
        <path d="M28 52c0 5 1.5 9 4 9s4-4 4-8" fill="#c8141f" />
      </Gel>
      <Gel>
        <path
          d="M8 54c0-5 4-8 9-8 3-3 8-3 11 0 3-3 8-3 11 0 3-3 8-3 11 0 3-3 8-3 11 0 3-3 8-3 11 0 5 0 8 3 8 8s-3 8-8 8c-3 3-8 3-11 0-3 3-8 3-11 0-3 3-8 3-11 0-3 3-8 3-11 0-3 3-8 3-11 0-5 0-9-3-9-8Z"
          fill={`url(#${u}-foam)`}
        />
        <circle cx="80" cy="25" r="8.5" fill={`url(#${u}-foam)`} />
      </Gel>
    </Piece>
  );
}

/** Pieces behind the body */
function BackDecor({ costume }: { costume: Costume }) {
  // gradient ids are per character: a hidden copy elsewhere must not lend its (unrendered) gradients
  const u = useId().replace(/:/g, "");
  switch (costume) {
    case "heroe":
      return (
        <Piece
          className="lq-cape"
          box={{ left: "-15%", top: "30%", width: "130%", height: "86%" }}
          viewBox="0 0 100 92"
          fit="none"
        >
          <defs>
            <linearGradient id={`${u}-cape`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff9a7a" />
              <stop offset="1" stopColor="#e0475c" />
            </linearGradient>
          </defs>
          <Gel>
            <path
              d="M30 2h40c8 16 18 42 24 66 2 9-5 13-9 6-3-5-8-4-10 3-2 10-11 10-12 0-1-7-7-8-10-1-3 9-12 9-13-1-1-6-7-7-10 0-3 7-11 5-9-6C11 46 22 18 30 2Z"
              fill={`url(#${u}-cape)`}
            />
            <circle cx="55" cy="88" r="3.4" fill="#e0475c" />
          </Gel>
        </Piece>
      );
    case "dino":
      return (
        <Piece
          box={{ left: "4%", top: "-17%", width: "78%", height: "39%" }}
          viewBox="0 0 100 50"
        >
          <defs>
            <linearGradient id={`${u}-plate`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e6ffc9" />
              <stop offset="1" stopColor="#7fd86a" />
            </linearGradient>
          </defs>
          <Gel>
            <g fill={`url(#${u}-plate)`}>
              <path
                d="M14 22c4 8 8 12 8 17a8 8 0 0 1-16 0c0-5 4-9 8-17Z"
                transform="rotate(-24 14 40)"
              />
              <path
                d="M36 6c5 10 10 15 10 22a10 10 0 0 1-20 0c0-7 5-12 10-22Z"
                transform="rotate(-10 36 38)"
              />
              <path
                d="M62 2c5 11 11 16 11 24a11 11 0 0 1-22 0c0-8 6-13 11-24Z"
                transform="rotate(6 62 36)"
              />
              <path
                d="M86 14c4 9 9 13 9 19a9 9 0 0 1-18 0c0-6 5-10 9-19Z"
                transform="rotate(20 86 42)"
              />
            </g>
          </Gel>
        </Piece>
      );
    default:
      return null;
  }
}

/** Pieces in front of the body */
function FrontDecor({ costume }: { costume: Costume }) {
  // gradient ids are per character: a hidden copy elsewhere must not lend its (unrendered) gradients
  const u = useId().replace(/:/g, "");
  switch (costume) {
    case "heroe":
      return (
        <Piece
          box={{ right: "8%", bottom: "8%", width: "22%", height: "22%" }}
          viewBox="0 0 24 24"
        >
          <defs>
            <linearGradient id={`${u}-star`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffe27a" />
              <stop offset="1" stopColor="#f5a623" />
            </linearGradient>
          </defs>
          <Gel s>
            <path
              d="M12 3.5 14.4 8.9l5.7.6-4.3 3.8 1.3 5.6L12 16l-5.1 2.9 1.3-5.6-4.3-3.8 5.7-.6L12 3.5Z"
              fill={`url(#${u}-star)`}
              stroke={`url(#${u}-star)`}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
          </Gel>
        </Piece>
      );
    case "dino":
      return (
        <>
          <span className="lq-blush" style={{ left: "12%" }} />
          <span className="lq-blush" style={{ right: "12%" }} />
        </>
      );
    case "mago":
      return (
        <Piece
          box={{ left: "12%", top: "-44%", width: "80%", height: "70%" }}
          viewBox="0 0 80 70"
        >
          <defs>
            <linearGradient id={`${u}-wiz`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#8f6bff" />
              <stop offset="1" stopColor="#3a1f9a" />
            </linearGradient>
          </defs>
          <Gel>
            <path
              d="M50 2c-8 8-20 30-26 52h34C55 36 52 22 60 12c-2-6-6-9-10-10Z"
              fill={`url(#${u}-wiz)`}
            />
            <path
              d="M2 58c0-6 17-10 38-10s38 4 38 10c0 4-6 6-12 6-2 0-3 5-5 5s-3-4-5-4H22c-2 0-3 6-5 6s-3-6-5-7c-6-1-10-3-10-6Z"
              fill={`url(#${u}-wiz)`}
            />
            <circle cx="43" cy="28" r="3.6" fill="#ffd86b" />
          </Gel>
        </Piece>
      );
    case "chef":
      return (
        <>
          <Piece
            box={{ left: "19%", top: "-36%", width: "62%", height: "50%" }}
            viewBox="0 0 70 56"
          >
            <defs>
              <linearGradient id={`${u}-toque`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="1" stopColor="#ece7e1" />
              </linearGradient>
            </defs>
            <Gel>
              <path
                d="M14 34c-9 0-13-8-10-14 3-7 11-8 15-5 1-8 8-13 16-13s15 5 16 13c4-3 12-2 15 5 3 6-1 14-10 14v13c0 3-2 5-5 5H19c-3 0-5-2-5-5V34Z"
                fill={`url(#${u}-toque)`}
              />
            </Gel>
          </Piece>
          <Piece
            box={{ left: "21%", bottom: "-10%", width: "58%", height: "30%" }}
            viewBox="0 0 60 34"
          >
            <Gel s>
              <path
                d="M4 4c16 6 36 6 52 0l-6 10c-6 3-14 4-20 4S16 17 10 14L4 4Z"
                fill="#ff6b4a"
              />
              <path d="M26 16l-6 13 10-5 10 5-6-13" fill="#ff8a6b" />
              <circle cx="30" cy="16" r="4" fill="#e8502f" />
              <circle cx="21" cy="31.5" r="2" fill="#ff6b4a" />
            </Gel>
          </Piece>
        </>
      );
    case "buzo":
      return (
        <>
          <span className="lq-helmet" />
          <span className="lq-helmet-glare" />
          <span
            className="lq-bubble"
            style={{ right: "-16%", top: "-8%", width: "12%", height: "12%" }}
          />
          <span
            className="lq-bubble"
            style={{ right: "-24%", top: "-24%", width: "8%", height: "8%" }}
          />
          <span
            className="lq-bubble"
            style={{ right: "-10%", top: "-32%", width: "5%", height: "5%" }}
          />
        </>
      );
    case "sombra":
      return (
        <>
          <Piece
            box={{ left: "-12%", top: "-18%", width: "124%", height: "122%" }}
            viewBox="0 0 100 100"
            fit="none"
          >
            <defs>
              <linearGradient id={`${u}-hood`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#57478c" />
                <stop offset="1" stopColor="#1c1630" />
              </linearGradient>
            </defs>
            <Gel>
              <path
                fillRule="evenodd"
                d="M50 1C68 7 86 22 93 44c5 16 3 32-4 44-4-8-8-14-12-18 4-6 6-12 6-18 0-16-15-28-33-28S17 36 17 52c0 6 2 12 6 18-4 4-8 10-12 18C4 76 2 60 7 44 14 22 32 7 50 1Z"
                fill={`url(#${u}-hood)`}
              />
            </Gel>
          </Piece>
          <Piece
            box={{ left: "32%", bottom: "-14%", width: "36%", height: "18%" }}
            viewBox="0 0 40 20"
          >
            <Gel s>
              <g fill="#3a3058">
                <path d="M10 0c2 6 4 9 4 12a4 4 0 0 1-8 0c0-3 2-6 4-12Z" />
                <path d="M28 0c1.5 4 3 6 3 8a3 3 0 0 1-6 0c0-2 1.5-4 3-8Z" />
              </g>
            </Gel>
          </Piece>
        </>
      );
    case "hechicera":
      return (
        <>
          <Piece
            className="lq-moon"
            box={{ right: "-8%", top: "-16%", width: "32%", height: "32%" }}
            viewBox="0 0 40 40"
          >
            <defs>
              <linearGradient id={`${u}-moon`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="1" stopColor="#bfe9ff" />
              </linearGradient>
            </defs>
            <Gel s>
              <path
                d="M27 4a16 16 0 1 0 9 26A13 13 0 1 1 27 4Z"
                fill={`url(#${u}-moon)`}
                stroke={`url(#${u}-moon)`}
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </Gel>
          </Piece>
          <Piece
            className="lq-float"
            box={{ left: "-18%", top: "26%", width: "16%", height: "40%" }}
            viewBox="0 0 20 50"
          >
            <Gel s>
              <path
                d="M10 1c3 5 5.5 8 5.5 11a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-11Z"
                fill="#8ff0e2"
              />
              <path
                d="M6 22c2.2 3.6 4 5.6 4 7.6a4 4 0 0 1-8 0c0-2 1.8-4 4-7.6Z"
                fill="#ff8fd6"
              />
              <path
                d="M13 38c2 3 3.4 4.8 3.4 6.4a3.4 3.4 0 0 1-6.8 0c0-1.6 1.4-3.4 3.4-6.4Z"
                fill="#7fd8ff"
              />
            </Gel>
          </Piece>
        </>
      );
    default:
      return null;
  }
}

/** Small static drop for message rows, the sidebar and the costume picker */
export function OrbAvatar({
  size = 28,
  costume,
}: {
  size?: number;
  costume: Costume;
}) {
  const body: Record<Costume, [string, string, string]> = {
    liquido: ["#2a3cf4", "#1f30e6", "#1a28d6"],
    burbuja: ["#ffd0e6", "#9fdcff", "#a78bfa"],
    heroe: ["#5a66ec", "#3a44c4", "#262c96"],
    dino: ["#9be887", "#5fcf6b", "#36a356"],
    mago: ["#6a4bd6", "#4b2fb0", "#2c1b7a"],
    chef: ["#fff6ea", "#ffdcbc", "#f2b58a"],
    buzo: ["#86e4f7", "#3fb8e6", "#2266c4"],
    sombra: ["#3d3358", "#261f3d", "#120e1f"],
    hechicera: ["#b2f3eb", "#6fd8cd", "#2a9f9e"],
  };
  const eye: Record<Costume, string> = {
    liquido: "#ffffff",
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
    liquido: "#23275e",
    burbuja: "#3d3980",
    heroe: "url(#oa-iris)",
    dino: "#1d4026",
    mago: "#1a1048",
    chef: "#55301b",
    buzo: "#164a78",
    sombra: "#0e0a17",
    hechicera: "#0c3a44",
  };
  const [a, b, c] = body[costume];
  const id = `oa-${costume}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden
      className="shrink-0 drop-shadow-[0_3px_8px_rgba(40,50,200,.3)]"
    >
      <defs>
        <linearGradient id={id} x1=".2" y1="0" x2=".6" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset=".5" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <linearGradient id="oa-iris" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2ff0cf" />
          <stop offset="1" stopColor="#0aa59a" />
        </linearGradient>
      </defs>
      <path
        d="M33 5c9 0 15 3 20 3 6 0 8 6 8 13 0 6-2 9-2 15 0 9-9 22-26 22C15 58 4 49 4 35 4 18 18 5 33 5Z"
        fill={`url(#${id})`}
      />
      <path
        d="M14 19c4-6 10-9 16-9"
        stroke="#fff"
        strokeOpacity=".8"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
      <ellipse
        cx="53"
        cy="18"
        rx="2.2"
        ry="1.1"
        fill="#fff"
        fillOpacity=".85"
      />
      <rect
        x="12"
        y="22"
        width="40"
        height="20"
        rx="10"
        fill={visor[costume]}
      />
      <rect x="22" y="26" width="5" height="10" rx="2.5" fill={eye[costume]} />
      <rect x="37" y="26" width="5" height="10" rx="2.5" fill={eye[costume]} />
    </svg>
  );
}
