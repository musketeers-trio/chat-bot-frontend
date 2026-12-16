"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { COSTUMES, type Costume } from "./costumes";
import type { SeasonPref } from "./season";

export type Tone = "cercano" | "profesional" | "divertido" | "calmado";
export type HeaderStyle = "gradient" | "solid" | "none";
/** How cards and frames feel: flat (hairline, like a tool), glass (frosted blur) or liquid (blur + light rim). */
export type Surface = "flat" | "glass" | "liquid";
/** Animated wallpaper behind the panel */
export type AmbientStyle = "aurora" | "off";

export type Settings = {
  /** Assistant name: fixed, it's the product ("Musk") */
  name: string;
  /** How the assistant calls you ("Pablo"); "" = no name */
  userName: string;
  subtitle: string;
  starters: string[];
  /** Brand color (hex) that drives buttons, bubbles and the top wash */
  accent: string;
  /** Top of the screen: Device-Key-like gradient wash, flat tint, or neutral */
  header: HeaderStyle;
  /** Surface style of frames and cards */
  surface: Surface;
  /** 0–100: how much of the brand color tints the canvas, frame and cards */
  tint: number;
  /** Animated liquid wallpaper (aurora) or none */
  ambient: AmbientStyle;
  /** 0–100: intensity of the wallpaper */
  ambientLevel: number;
  tone: Tone;
  /** "" = server default; "browser:<name>" = a browser voice; else a provider voice id */
  voiceId: string;
  /** Listen in the background for "Hola <name>" */
  wakeWord: boolean;
  /** Orbe's outfit */
  costume: Costume;
  /** Seasonal decoration (Christmas…). "auto" follows the calendar */
  season: SeasonPref;
  /** Settings revision, for one-time migrations */
  rev?: number;
};

export const DEFAULTS: Settings = {
  name: "Musk",
  userName: "",
  subtitle: "Escríbeme o háblame con el botón de voz. Guardo cada conversación para que la retomes cuando quieras.",
  starters: ["¿Qué puedes hacer?", "Dame una idea creativa", "Ayúdame a escribir un correo", "Resume un texto por mí"],
  accent: "#1951fc",
  header: "none",
  surface: "glass",
  tint: 30,
  ambient: "aurora",
  ambientLevel: 55,
  tone: "cercano",
  voiceId: "",
  wakeWord: false,
  costume: "liquido",
  season: "auto",
  rev: 2,
};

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

export const SURFACES: Record<Surface, { label: string; hint: string }> = {
  flat: { label: "Plano", hint: "Líneas finas, sin blur" },
  glass: { label: "Cristal", hint: "Vidrio esmerilado" },
  liquid: { label: "Líquido", hint: "Blur y borde de luz" },
};

export const HEADERS: Record<HeaderStyle, { label: string; hint: string }> = {
  gradient: { label: "Degradado", hint: "Color que se funde" },
  solid: { label: "Sólido", hint: "Banda de color" },
  none: { label: "Neutro", hint: "Sin color arriba" },
};

/** Character colors: [highlight, main, deep, accent] */
export const TONES: Record<Tone, { label: string; hint: string }> = {
  cercano: { label: "Cercano", hint: "Cálido, como un amigo" },
  profesional: { label: "Profesional", hint: "Claro y directo" },
  divertido: { label: "Divertido", hint: "Con chispa y energía" },
  calmado: { label: "Calmado", hint: "Pausado y sereno" },
};

const KEY = "cb.settings.v2";
const EVENT = "cb-settings";
let cache: Settings | null = null;
const HEX = /^#[0-9a-f]{6}$/i;

function sanitize(raw: Partial<Settings>): Settings {
  const s = { ...DEFAULTS, ...raw };
  // rev 2: "Líquido" became the default character. Saved settings from before it
  // still carry the old default (Burbuja), so they move to the new one once.
  if ((raw.rev ?? 1) < 2) {
    if (s.costume === "burbuja") s.costume = "liquido";
    s.rev = 2;
  }
  if (!HEX.test(s.accent)) s.accent = DEFAULTS.accent;
  if (!["flat", "glass", "liquid"].includes(s.surface)) s.surface = DEFAULTS.surface;
  if (!["aurora", "off"].includes(s.ambient)) s.ambient = DEFAULTS.ambient;
  const pct = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : d);
  s.tint = pct(s.tint, DEFAULTS.tint);
  s.ambientLevel = pct(s.ambientLevel, DEFAULTS.ambientLevel);
  s.name = DEFAULTS.name;
  if (!["auto", "navidad", "off"].includes(s.season)) s.season = DEFAULTS.season;
  if (!COSTUMES.some((c) => c.id === s.costume)) s.costume = DEFAULTS.costume; // the app's name can't be changed
  s.userName = typeof s.userName === "string" ? s.userName.replace(/\s+/g, " ").trim().slice(0, 30) : "";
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

/** Supporting tones derived from the brand color (glows, light bars). */
function toneVars(accent: string): Record<string, string> {
  return {
    "--c1": `color-mix(in oklab, ${accent} 45%, white)`,
    "--c2": accent,
    "--c3": `color-mix(in oklab, ${accent} 55%, black)`,
    "--c4": shade(accent, 40, 0.06),
  };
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
    for (const [k, v] of Object.entries({ ...accentVars(s.accent), ...toneVars(s.accent) })) {
      root.style.setProperty(k, v);
    }
    root.dataset.header = s.header;
    root.dataset.surface = s.surface;
    root.dataset.ambient = s.ambient;
    root.style.setProperty("--tint", String(s.tint / 100));
    root.style.setProperty("--amb", String(s.ambientLevel / 100));
  }, [s.accent, s.header, s.surface, s.ambient, s.tint, s.ambientLevel]);
}
