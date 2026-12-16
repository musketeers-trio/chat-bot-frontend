"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { COSTUMES, type Costume } from "./costumes";
import type { SeasonPref } from "./season";
import { isEmbedPath } from "./embed-look";

export type Tone = "cercano" | "profesional" | "divertido" | "calmado";
export type HeaderStyle = "gradient" | "solid" | "none";
/** How cards and frames feel: flat (hairline, like a tool), glass (frosted blur) or liquid (blur + light rim). */
export type Surface = "flat" | "glass" | "liquid";
/** Animated wallpaper behind the panel */
export type AmbientStyle = "aurora" | "off";

export type Settings = {
  /** Assistant name: fixed, it's the product ("Maker") */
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
  /** Small on/off preferences of the interface (sound, collapsed sidebar, tours seen...), by key */
  prefs: Record<string, boolean>;
  theme: "dark" | "light";
};

export const DEFAULTS: Settings = {
  name: "Maker",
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
  prefs: {},
  theme: "light",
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
  if (s.theme !== "dark") s.theme = "light";
  s.prefs =
    typeof s.prefs === "object" && s.prefs !== null && !Array.isArray(s.prefs)
      ? Object.fromEntries(Object.entries(s.prefs).filter(([, v]) => typeof v === "boolean"))
      : {};
  return s;
}

/*
 * Two modes, decided at build time by NEXT_PUBLIC_API_URL:
 *  - Backend: the settings belong to the signed-in person and live in the backend database
 *    (/api/backend/me/settings). The screen keeps a copy in memory so a color picker stays
 *    instant; changes are saved a moment after the last one. Nothing is kept in the browser.
 *  - Local (no backend): this browser's localStorage, as in the prototype.
 */
const BACKEND = !!process.env.NEXT_PUBLIC_API_URL;
const REMOTE = "/api/backend/me/settings";
const LOCAL_KEY = "cb.settings.v1";
const SAVE_DELAY_MS = 500;

let loading: Promise<void> | null = null;
let loaded = !BACKEND; // local settings are known right away
let saveTimer: ReturnType<typeof setTimeout> | undefined;

async function fetchRemote(): Promise<Partial<Settings> | null | undefined> {
  try {
    const res = await fetch(REMOTE, { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!res.ok) return undefined; // signed out, or the server is down: keep what is shown
    const body = (await res.json()) as { data?: { settings?: Partial<Settings> | null } };
    return body.data?.settings ?? null;
  } catch {
    return undefined;
  }
}

async function putRemote(value: Settings) {
  try {
    await fetch(REMOTE, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ settings: value }),
    });
  } catch {}
}

/** Inside a host's iframe there is no signed-in person: defaults only, no settings requests at all. */
const localOnly = () => typeof location !== "undefined" && isEmbedPath(location.pathname);

let seeded = "";
/** Embed pages only: wear the company's look (costume, season, tone, accent...). Never saved anywhere. */
export function seedEmbedSettings(patch: Partial<Settings>) {
  if (!localOnly()) return;
  const key = JSON.stringify(patch);
  if (key === seeded) return;
  seeded = key;
  cache = sanitize({ ...DEFAULTS, ...patch });
}

/** Reads the person's settings once (backend mode). */
function loadRemote(): Promise<void> {
  loading ??= (async () => {
    const remote = await fetchRemote();
    if (remote === undefined) {
      loading = null; // try again on the next subscription
      return;
    }
    cache = sanitize(remote ?? {});
    loaded = true;
    window.dispatchEvent(new Event(EVENT));
  })();
  return loading;
}

/** Saves a change still waiting for its delay (call before signing out). */
export async function flushSettings() {
  if (!BACKEND || saveTimer === undefined || !loaded || !cache) return;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  await putRemote(cache);
}

/** Forget what was read for the previous person (sign-out, or signing in as someone else). */
export function forgetSettings() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  cache = null;
  loading = null;
  loaded = !BACKEND;
  window.dispatchEvent(new Event(EVENT));
}

export function getSettings(): Settings {
  if (cache) return cache;
  if (BACKEND) {
    cache = sanitize({});
    return cache;
  }
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    cache = sanitize(raw ? (JSON.parse(raw) as Partial<Settings>) : {});
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  if (BACKEND) {
    if (!loaded && !localOnly()) void loadRemote();
    return () => window.removeEventListener(EVENT, cb);
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_KEY) {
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

function saveSoon() {
  if (localOnly()) return;
  if (!BACKEND) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(cache));
    } catch {}
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    // Never overwrite the saved settings with defaults before they were read.
    void (loading ?? loadRemote()).then(() => {
      if (loaded && cache) void putRemote(cache);
    });
  }, SAVE_DELAY_MS);
}

export function updateSettings(patch: Partial<Settings>) {
  cache = sanitize({ ...getSettings(), ...patch });
  saveSoon();
  window.dispatchEvent(new Event(EVENT));
}

export function resetSettings() {
  if (!BACKEND) {
    try {
      localStorage.removeItem(LOCAL_KEY);
    } catch {}
    cache = null;
  } else {
    cache = sanitize({});
    saveSoon();
  }
  window.dispatchEvent(new Event(EVENT));
}

/** `true` once the person's saved settings were read (their saved tours and preferences are known). */
export function useSettingsLoaded(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(EVENT, cb);
      return () => window.removeEventListener(EVENT, cb);
    },
    () => loaded,
    () => false,
  );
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
export function toneVars(accent: string): Record<string, string> {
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
  const ready = useSettingsLoaded();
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
  // The saved theme applies once the settings are read (before that: light, or what was picked).
  useEffect(() => {
    if (ready) document.documentElement.dataset.theme = s.theme;
  }, [ready, s.theme]);
}
