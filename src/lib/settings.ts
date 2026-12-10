"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Shape } from "./shapes";

export type Skin = "accent" | "ocean" | "aurora" | "violet" | "sunset" | "mint";
export type Tone = "cercano" | "profesional" | "divertido" | "calmado";
export type HeaderStyle = "gradient" | "solid" | "none";

export type Settings = {
  /** Assistant identity and copy */
  name: string;
  subtitle: string;
  starters: string[];
  /** Brand color (hex) that drives buttons, bubbles and the top wash */
  accent: string;
  /** Top of the screen: Device-Key-like gradient wash, flat tint, or neutral */
  header: HeaderStyle;
  /** Character colors; "accent" follows the brand color */
  skin: Skin;
  tone: Tone;
  /** "" = server default; "browser:<name>" = a browser voice; else a provider voice id */
  voiceId: string;
  /** Listen in the background for "Hola <name>" */
  wakeWord: boolean;
  /** Emoji worn by the character ("" = none) */
  accessory: string;
  /** Body silhouette; eyes, mouth and animations stay the same */
  shape: Shape;
};

export const DEFAULTS: Settings = {
  name: "Musk",
  subtitle: "Escríbeme o háblame con el botón de voz. Guardo cada conversación para que la retomes cuando quieras.",
  starters: ["¿Qué puedes hacer?", "Dame una idea creativa", "Ayúdame a escribir un correo", "Resume un texto por mí"],
  accent: "#1951fc",
  header: "gradient",
  skin: "accent",
  tone: "cercano",
  voiceId: "",
  wakeWord: false,
  accessory: "",
  shape: "clasico",
};

/** Where each accessory sits: on the head, on the side of the head, or over the eyes */
export const ACCESSORIES: { emoji: string; label: string; spot: "top" | "side" | "eyes" | "ear" }[] = [
  { emoji: "🎩", label: "Sombrero", spot: "top" },
  { emoji: "👑", label: "Corona", spot: "top" },
  { emoji: "🧢", label: "Gorra", spot: "top" },
  { emoji: "🎉", label: "Fiesta", spot: "top" },
  { emoji: "🌸", label: "Flor", spot: "side" },
  { emoji: "🌻", label: "Girasol", spot: "side" },
  { emoji: "🎀", label: "Moño", spot: "side" },
  { emoji: "⭐", label: "Estrella", spot: "side" },
  { emoji: "🎄", label: "Navidad", spot: "side" },
  { emoji: "🕶️", label: "Gafas", spot: "eyes" },
  { emoji: "🎧", label: "Audífonos", spot: "ear" },
];

export const ACCENTS: { label: string; hex: string }[] = [
  { label: "Azul", hex: "#1951fc" },
  { label: "Cielo", hex: "#0ea5e9" },
  { label: "Índigo", hex: "#4f46e5" },
  { label: "Violeta", hex: "#7c3aed" },
  { label: "Fucsia", hex: "#c026d3" },
  { label: "Rosa", hex: "#e11d48" },
  { label: "Naranja", hex: "#f97316" },
  { label: "Ámbar", hex: "#d97706" },
  { label: "Verde", hex: "#16a34a" },
  { label: "Turquesa", hex: "#0d9488" },
  { label: "Grafito", hex: "#334155" },
];

export const HEADERS: Record<HeaderStyle, { label: string; hint: string }> = {
  gradient: { label: "Degradado", hint: "Color que se funde" },
  solid: { label: "Sólido", hint: "Banda de color" },
  none: { label: "Neutro", hint: "Sin color arriba" },
};

/** Character colors: [highlight, main, deep, accent] */
export const SKINS: Record<Exclude<Skin, "accent">, { label: string; colors: [string, string, string, string] }> = {
  ocean: { label: "Océano", colors: ["#38bdf8", "#1951fc", "#0b2cb1", "#7c6bff"] },
  aurora: { label: "Aurora", colors: ["#5eead4", "#0ea5e9", "#0f766e", "#a3e635"] },
  violet: { label: "Violeta", colors: ["#f0abfc", "#8b5cf6", "#4c1d95", "#38bdf8"] },
  sunset: { label: "Atardecer", colors: ["#fdba74", "#f97316", "#be123c", "#facc15"] },
  mint: { label: "Menta", colors: ["#bbf7d0", "#22c55e", "#15803d", "#2dd4bf"] },
};

export const TONES: Record<Tone, { label: string; hint: string }> = {
  cercano: { label: "Cercano", hint: "Cálido, como un amigo" },
  profesional: { label: "Profesional", hint: "Claro y directo" },
  divertido: { label: "Divertido", hint: "Con chispa y energía" },
  calmado: { label: "Calmado", hint: "Pausado y sereno" },
};

const KEY = "cb.settings.v1";
const EVENT = "cb-settings";
let cache: Settings | null = null;
const HEX = /^#[0-9a-f]{6}$/i;

function sanitize(raw: Partial<Settings>): Settings {
  const s = { ...DEFAULTS, ...raw };
  if (!HEX.test(s.accent)) s.accent = DEFAULTS.accent;
  if (!s.name.trim()) s.name = DEFAULTS.name;
  // old default said "tócame para hablar": tapping now makes it react instead
  if (s.subtitle.startsWith("Escríbeme o tócame para hablar por voz")) s.subtitle = DEFAULTS.subtitle;
  if (!Array.isArray(s.starters)) s.starters = DEFAULTS.starters;
  return s;
}

export function getSettings(): Settings {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = sanitize(raw ? (JSON.parse(raw) as Partial<Settings>) : {});
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      cb();
    }
  };
  window.addEventListener("storage", onStorage); // other tabs (chat ⇄ studio)
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function updateSettings(patch: Partial<Settings>) {
  cache = sanitize({ ...getSettings(), ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function resetSettings() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
  cache = null;
  window.dispatchEvent(new Event(EVENT));
}

export function useSettings() {
  const settings = useSyncExternalStore(subscribe, getSettings, () => DEFAULTS);
  const update = useCallback((patch: Partial<Settings>) => updateSettings(patch), []);
  return [settings, update] as const;
}

/* ---- color math in JS (works in every browser, unlike CSS relative colors) ---- */
function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToHex(h: number, s: number, l: number) {
  h = ((h % 360) + 360) % 360;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return "#" + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
}
/** Same color family: hue shifted, lightness nudged */
export function shade(hex: string, dh: number, dl: number) {
  const [h, s, l] = hexToHsl(hex);
  return hslToHex(h + dh, s, Math.max(0.05, Math.min(0.92, l + dl)));
}

/** CSS variables for the character colors. "accent" derives them from the brand color. */
export function skinVars(skin: Skin, accent: string): Record<string, string> {
  if (skin === "accent") {
    return {
      "--c1": `color-mix(in oklab, ${accent} 45%, white)`,
      "--c2": accent,
      "--c3": `color-mix(in oklab, ${accent} 55%, black)`,
      "--c4": shade(accent, 40, 0.06),
    };
  }
  const [c1, c2, c3, c4] = SKINS[skin].colors;
  return { "--c1": c1, "--c2": c2, "--c3": c3, "--c4": c4 };
}

/** Brand variables derived from one accent color. */
export function accentVars(accent: string): Record<string, string> {
  return {
    "--accent": accent,
    "--accent-2": shade(accent, -18, 0.12),
    "--accent-soft": `color-mix(in oklab, ${accent} 35%, white)`,
    "--accent-deep": `color-mix(in oklab, ${accent} 60%, black)`,
  };
}

/** Applies the brand + character colors and header style to the whole page. */
export function useApplyLook() {
  const [s] = useSettings();
  useEffect(() => {
    const root = document.documentElement;
    for (const [k, v] of Object.entries({ ...accentVars(s.accent), ...skinVars(s.skin, s.accent) })) {
      root.style.setProperty(k, v);
    }
    root.dataset.header = s.header;
  }, [s.accent, s.skin, s.header]);
}
