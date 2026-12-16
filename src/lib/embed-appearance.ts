/**
 * The company's own look for the embedded Musk (costume, accent, header, season, name, subtitle and
 * starters), as the backend sends it in `appearance` of the embed config. The backend only checks
 * shapes; everything is validated here against this app's own lists, and anything unknown falls
 * back to the defaults. Pure module (relative imports only) so it runs under `node --test`.
 */
import { COSTUMES, type Costume } from "./costumes.ts";

export type EmbedAppearance = {
  name: string;
  accent: string;
  header: "gradient" | "solid" | "none";
  costume: Costume;
  season: "auto" | "navidad" | "off";
  tone: "cercano" | "profesional" | "divertido" | "calmado";
  /** Company-written text under the name; "" when none. */
  subtitle: string;
  starters: string[];
};

/** Same values as `DEFAULTS` in settings.ts (a test keeps them in step). */
export const APPEARANCE_DEFAULTS: EmbedAppearance = {
  name: "Musk",
  accent: "#1951fc",
  header: "gradient",
  costume: "burbuja",
  season: "auto",
  tone: "cercano",
  subtitle: "",
  starters: [],
};

export const HEADER_IDS = ["gradient", "solid", "none"] as const;
export const SEASON_IDS = ["auto", "navidad", "off"] as const;
export const TONE_IDS = ["cercano", "profesional", "divertido", "calmado"] as const;

/** Only this shape ever reaches a CSS variable. */
const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHexColor = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

const CONTROL = /[\u0000-\u001f\u007f]/g;
function text(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}
const oneOf = <T extends string>(v: unknown, ids: readonly T[], fallback: T): T => (typeof v === "string" && (ids as readonly string[]).includes(v) ? (v as T) : fallback);

/** The subtitle the console ships by default talks about the voice button, which the embed does not have. */
const CONSOLE_SUBTITLE = /^Escríbeme o (háblame|tócame)/;

export function parseAppearance(raw: unknown): EmbedAppearance {
  const a = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const subtitle = text(a.subtitle, 280);
  return {
    name: text(a.name, 40) || APPEARANCE_DEFAULTS.name,
    accent: isHexColor(a.accent) ? a.accent.toLowerCase() : APPEARANCE_DEFAULTS.accent,
    header: oneOf(a.header, HEADER_IDS, APPEARANCE_DEFAULTS.header),
    costume: oneOf(a.costume, COSTUMES.map((c) => c.id), APPEARANCE_DEFAULTS.costume),
    season: oneOf(a.season, SEASON_IDS, APPEARANCE_DEFAULTS.season),
    tone: oneOf(a.tone, TONE_IDS, APPEARANCE_DEFAULTS.tone),
    subtitle: CONSOLE_SUBTITLE.test(subtitle) ? "" : subtitle,
    starters: (Array.isArray(a.starters) ? a.starters : []).map((s) => text(s, 80)).filter(Boolean).slice(0, 6),
  };
}
