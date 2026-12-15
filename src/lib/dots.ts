"use client";

import { companyStore, oneOf, str, uid, type Outcome } from "./company-store";
import { startsOpen } from "./dot-launch";
import { cleanSkillIds } from "./dot-skills";

/**
 * Dots: small helpers a company puts inside its own platforms (website, web app, intranet).
 * Each Dot has its own name, avatar, greeting, instructions and the sites where it may run.
 *
 * PROTOTYPE: stored in this browser, and the embed script does not exist yet. The snippet shown
 * in the panel is what the backend will serve; see docs/backend-pending.md, "Dots".
 */

export type DotPosition = "derecha" | "izquierda";

export type Dot = {
  id: string;
  /** Public identifier the snippet carries. Not a secret: the allowed sites are what protect it. */
  key: string;
  name: string;
  /** Where it lives, in the company's words ("Tienda online", "Intranet") */
  platform: string;
  /** Sites allowed to load it: "acme.co" or "*.acme.co". Empty = nowhere, so it cannot run. */
  origins: string[];
  avatarId: string;
  greeting: string;
  instructions: string;
  color: string;
  position: DotPosition;
  /** Changes the avatar's face with the tags the agent writes ([feliz], [triste]…) */
  emotions: boolean;
  /** Speaks its answers out loud (ElevenLabs voice); the avatar moves with the audio */
  voice: boolean;
  /** Opens with the chat showing; off = the visitor sees a bubble and opens it */
  startOpen: boolean;
  /** Company skills this Dot may use (ids from the skills catalog) */
  skillIds: string[];
  active: boolean;
  createdAt: number;
  updatedAt: number;
};

export type DotDraft = Pick<Dot, "name" | "platform" | "origins" | "avatarId" | "greeting" | "instructions" | "color" | "position" | "emotions" | "voice" | "startOpen" | "skillIds">;

export const MAX_DOTS = 30;
export const MAX_ORIGINS = 10;
const HEX = /^#[0-9a-f]{6}$/i;
const HOST = /^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
export const DOT_COLORS = ["#1951fc", "#7c3aed", "#0ea5e9", "#0d9488", "#16a34a", "#f97316", "#e11d48", "#334155"];

/** "https://www.Acme.co/tienda?x=1" -> "www.acme.co". Empty when it is not a site. */
export function cleanOrigin(v: string): string {
  const host = v.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "");
  return HOST.test(host) ? host : "";
}

/** Would a page on `site` be allowed to load this Dot? Exact match, or "*.domain" for its subdomains. */
export function originAllowed(origins: string[], site: string): boolean {
  const host = cleanOrigin(site);
  if (!host) return false;
  return origins.some((o) => (o.startsWith("*.") ? host.endsWith(o.slice(1)) && host.length > o.length - 1 : host === o));
}

export const EMPTY_DRAFT: DotDraft = {
  name: "",
  platform: "",
  origins: [],
  avatarId: "",
  greeting: "Hola, ¿en qué te ayudo?",
  instructions: "",
  color: DOT_COLORS[0],
  position: "derecha",
  emotions: true,
  voice: false,
  startOpen: false,
  skillIds: [],
};

type Store = { dots: Dot[] };
const EMPTY: Store = { dots: [] };

function parse(raw: unknown): Store {
  const o = (raw && typeof raw === "object" ? raw : {}) as { dots?: unknown };
  const dots: Dot[] = [];
  for (const r of Array.isArray(o.dots) ? o.dots.slice(0, MAX_DOTS) : []) {
    if (!r || typeof r !== "object") continue;
    const d = r as Record<string, unknown>;
    const id = str(d.id, 40);
    const name = str(d.name, 40).trim();
    if (!id || !name) continue;
    dots.push({
      id,
      key: str(d.key, 40) || `dot_${id}`,
      name,
      platform: str(d.platform, 60),
      origins: (Array.isArray(d.origins) ? d.origins : []).filter((x): x is string => typeof x === "string" && HOST.test(x)).slice(0, MAX_ORIGINS),
      avatarId: str(d.avatarId, 40),
      greeting: str(d.greeting, 200),
      instructions: str(d.instructions, 1000),
      color: typeof d.color === "string" && HEX.test(d.color) ? d.color : DOT_COLORS[0],
      position: oneOf<DotPosition>(d.position, ["derecha", "izquierda"], "derecha"),
      emotions: d.emotions !== false,
      voice: d.voice === true,
      startOpen: startsOpen(d.startOpen),
      skillIds: cleanSkillIds(d.skillIds),
      active: d.active !== false,
      createdAt: typeof d.createdAt === "number" ? d.createdAt : 0,
      updatedAt: typeof d.updatedAt === "number" ? d.updatedAt : 0,
    });
  }
  return { dots };
}

const store = companyStore("dots", 1, parse, EMPTY);

export const useDots = (companyId: string) => store.useStore(companyId).dots;

function check(d: DotDraft): string {
  if (d.name.replace(/\s+/g, " ").trim().length < 2) return "Ponle un nombre al Dot.";
  if (d.origins.length === 0) return "Añade al menos un sitio donde puede funcionar.";
  return "";
}

export function createDot(companyId: string, d: DotDraft): Outcome<Dot> {
  const bad = check(d);
  if (bad) return { ok: false, message: bad };
  const list = store.read(companyId).dots;
  if (list.length >= MAX_DOTS) return { ok: false, message: `Llegaste al máximo de ${MAX_DOTS} Dots.` };
  const id = uid("d").slice(2);
  const now = Date.now();
  const dot: Dot = { ...d, name: d.name.replace(/\s+/g, " ").trim(), id, key: `dot_${Math.random().toString(36).slice(2, 12)}`, active: true, createdAt: now, updatedAt: now };
  if (!store.write(companyId, { dots: [dot, ...list] })) return { ok: false, message: "No se pudo guardar en este navegador." };
  return { ok: true, data: dot };
}

export function updateDot(companyId: string, id: string, d: DotDraft): Outcome {
  const bad = check(d);
  if (bad) return { ok: false, message: bad };
  store.update(companyId, (s) => ({ dots: s.dots.map((x) => (x.id === id ? { ...x, ...d, name: d.name.replace(/\s+/g, " ").trim(), updatedAt: Date.now() } : x)) }));
  return { ok: true, data: undefined };
}

export const setDotActive = (companyId: string, id: string, active: boolean) => store.update(companyId, (s) => ({ dots: s.dots.map((x) => (x.id === id ? { ...x, active, updatedAt: Date.now() } : x)) }));
export const removeDot = (companyId: string, id: string) => store.update(companyId, (s) => ({ dots: s.dots.filter((x) => x.id !== id) }));

/** Clears the avatar a deleted prototype leaves behind, so no Dot points at nothing. */
export const detachAvatar = (companyId: string, avatarId: string) => store.update(companyId, (s) => ({ dots: s.dots.map((x) => (x.avatarId === avatarId ? { ...x, avatarId: "" } : x)) }));

/** What the company pastes into its site. The script URL is a placeholder until the backend serves the widget. */
export const embedSnippet = (d: Dot, base: string) => `<script async src="${base}/dot.js" data-dot="${d.key}"></script>`;
