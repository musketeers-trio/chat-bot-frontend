import type { Look } from "@/lib/assistants";
import { useSnapshot } from "./snapshots";

/** Flat drawing of an assistant: only while the 3D portrait is not ready, or where WebGL does not work. */
function FlatAvatar({ look, size = 44, initial, label }: { look: Look; size?: number; initial?: string; label?: string }) {
  const dark = "#1c1917";
  const coat = look.shirtStyle === "bata" ? "#f8fafc" : look.shirt;
  const tie = look.shirt.toLowerCase() === "#e11d48" ? "#1951fc" : "#e11d48";
  const topHair = "M19 28c0-9 5-15 13-15s13 6 13 15c-3-5-7-7-13-7s-10 2-13 7z";
  const h = look.hairStyle;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="shrink-0">
      <rect width="64" height="64" rx="18" style={{ fill: "color-mix(in oklab, currentColor 8%, transparent)" }} />

      {/* hair that sits behind the head */}
      {h === "largo" && <rect x="17" y="18" width="30" height="36" rx="12" fill={look.hair} />}
      {h === "afro" && <circle cx="32" cy="23" r="18" fill={look.hair} />}
      {h === "coletas" && (
        <g fill={look.hair}>
          <rect x="11" y="28" width="7" height="16" rx="3.5" />
          <rect x="46" y="28" width="7" height="16" rx="3.5" />
        </g>
      )}

      {/* shoulders and clothes */}
      <path d="M10 64c0-12 9-18 22-18s22 6 22 18z" fill={coat} />
      {look.shirtStyle === "saco" && (
        <g>
          <path d="M26 47l6 10 6-10-3-1h-6z" fill="#f8fafc" />
          <path d="M31 50h2l1 8-2 3-2-3z" fill={tie} />
        </g>
      )}
      {look.shirtStyle === "buzo" && <path d="M22 47c3 4 17 4 20 0-2-3-5-4-10-4s-8 1-10 4z" fill={look.shirt} stroke="#000" strokeOpacity=".15" strokeWidth="1.2" />}
      {look.shirtStyle === "overol" && (
        <g fill={look.pants}>
          <rect x="23" y="54" width="18" height="10" rx="2" />
          <rect x="23" y="47" width="3.4" height="9" />
          <rect x="37.6" y="47" width="3.4" height="9" />
        </g>
      )}
      {look.shirtStyle === "bata" && <path d="M26 47l6 6 6-6v4l-6 4-6-4z" fill={look.shirt} />}
      {look.logo && (
        <g>
          <circle cx={look.shirtStyle === "saco" ? 44 : 32} cy={look.shirtStyle === "overol" ? 59 : 56} r="4.2" fill="#fff" opacity=".92" />
          {initial && (
            <text x={look.shirtStyle === "saco" ? 44 : 32} y={look.shirtStyle === "overol" ? 61 : 58} textAnchor="middle" fontSize="6" fontWeight="700" fill={look.shirt} fontFamily="system-ui, sans-serif">
              {initial}
            </text>
          )}
        </g>
      )}

      {/* neck + head */}
      <rect x="28" y="38" width="8" height="9" rx="3" fill={look.skin} />
      {look.scarf && (
        <g fill="#ef4444">
          <rect x="24" y="43" width="16" height="6" rx="3" />
          <rect x="35" y="45" width="5" height="12" rx="2" />
        </g>
      )}
      <circle cx="32" cy="29" r="13" fill={look.skin} />

      {/* hair on top */}
      {(h === "corto" || h === "largo" || h === "mono" || h === "coletas") && <path d={topHair} fill={look.hair} />}
      {h === "afro" && <path d="M20 27c1-6 5-9 12-9s11 3 12 9c-3-3-7-4-12-4s-9 1-12 4z" fill={look.hair} />}
      {h === "mohicano" && <rect x="29" y="8" width="6" height="14" rx="3" fill={look.hair} />}
      {h === "mono" && <circle cx="32" cy="10" r="5.4" fill={look.hair} />}

      {/* face */}
      <circle cx="27" cy="30" r="1.6" fill={dark} />
      <circle cx="37" cy="30" r="1.6" fill={dark} />
      <path d="M28.5 35.5q3.5 2.6 7 0" fill="none" stroke={dark} strokeWidth="1.5" strokeLinecap="round" opacity=".7" />
      {look.eyes === "gafas" && (
        <g fill="none" stroke={dark} strokeWidth="1.6">
          <circle cx="27" cy="30" r="4.4" />
          <circle cx="37" cy="30" r="4.4" />
          <path d="M31.4 30h1.2" />
        </g>
      )}
      {look.eyes === "sol" && (
        <g fill={dark}>
          <rect x="21.6" y="26.6" width="10" height="7" rx="2.6" />
          <rect x="32.4" y="26.6" width="10" height="7" rx="2.6" />
          <rect x="31" y="28" width="2" height="1.6" />
        </g>
      )}
      {look.headset && (
        <g fill="none" stroke={dark} strokeWidth="2.2" strokeLinecap="round">
          <path d="M19.5 29c0-8 5-13 12.5-13s12.5 5 12.5 13" />
          <rect x="16.8" y="27" width="4.4" height="8" rx="2" fill={dark} stroke="none" />
          <rect x="42.8" y="27" width="4.4" height="8" rx="2" fill={dark} stroke="none" />
          <path d="M45 35c0 4-3 6-8 6" strokeWidth="1.6" />
        </g>
      )}

      {/* hats */}
      {look.hat === "gorra" && (
        <g>
          <path d="M19 24c0-8 5-12 13-12s13 4 13 12z" fill={look.shirt} />
          <rect x="30" y="22" width="22" height="4" rx="2" fill={look.shirt} opacity=".85" />
        </g>
      )}
      {look.hat === "sombrero" && (
        <g fill="#d9b44a">
          <ellipse cx="32" cy="19" rx="23" ry="4.4" />
          <rect x="22" y="6" width="20" height="14" rx="4" />
          <rect x="22" y="15" width="20" height="3.4" fill="#b4421a" />
        </g>
      )}
      {look.hat === "corona" && <path d="M20 19l2-11 6 6 4-9 4 9 6-6 2 11z" fill="#f5c518" stroke="#b8860b" strokeWidth="1" strokeLinejoin="round" />}
      {look.hat === "antenas" && (
        <g stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round">
          <path d="M27 17L23 6M37 17l4-11" fill="none" />
          <circle cx="23" cy="5.6" r="2.6" fill="#4ade80" stroke="none" />
          <circle cx="41" cy="5.6" r="2.6" fill="#4ade80" stroke="none" />
        </g>
      )}
    </svg>
  );
}

/**
 * Portrait of an assistant for lists, the dock and cards: the same block figure the 3D office draws, photographed once
 * per look. It shows the flat drawing until the photo is ready (or always, where WebGL does not work).
 */
export function Avatar({ look, size = 44, initial, label }: { look: Look; size?: number; initial?: string; label?: string }) {
  const src = useSnapshot(look, initial ?? "");
  if (!src) return <FlatAvatar look={look} size={size} initial={initial} label={label} />;
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden" style={{ width: size, height: size, borderRadius: size * 0.28, background: "color-mix(in oklab, currentColor 8%, transparent)" }} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small image made in the browser */}
      <img src={src} alt="" width={size} height={size} draggable={false} style={{ width: size, height: size }} />
    </span>
  );
}
