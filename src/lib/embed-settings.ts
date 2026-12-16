/**
 * The company's embed settings: where its chat may be shown (allowed origins), the theme and the
 * greeting. Read and saved through `/api/backend/company/embed` (the backend's
 * `GET`/`PUT /api/v1/company/embed`). Pure module (relative imports only, `fetch` injected) so it
 * runs under `node --test`. The backend validates again: this only gives early, readable feedback.
 */

export type EmbedTheme = "light" | "dark" | "auto";
export const THEMES: { id: EmbedTheme; label: string }[] = [
  { id: "auto", label: "Automático" },
  { id: "light", label: "Claro" },
  { id: "dark", label: "Oscuro" },
];

export type EmbedSettings = { theme: EmbedTheme; greeting: string; allowedOrigins: string[]; updatedAt: string | null };
export type Outcome<T> = { ok: true; data: T } | { ok: false; message: string };

export const MAX_ORIGINS = 20;
export const MAX_GREETING = 280;
const ENDPOINT = "/api/backend/company/embed";

const ORIGIN = /^(https?):\/\/([a-z0-9.-]+)(?::(\d{1,5}))?\/?$/i;
const LOCAL = new Set(["localhost", "127.0.0.1"]);
const PUBLIC_HOST = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
const DEFAULT_PORT: Record<string, number> = { http: 80, https: 443 };

/**
 * The origin in its one stored form (`https://host[:port]`, lower case, default port left out), or
 * "" when it is not a single site. Wildcards, paths, credentials and IP addresses are refused;
 * `http` only for localhost (the backend accepts it only in development).
 */
export function normalizeOrigin(raw: string): string {
  const m = ORIGIN.exec(raw);
  if (!m || raw.length > 255) return "";
  const scheme = m[1].toLowerCase();
  const host = m[2].toLowerCase();
  const port = m[3] === undefined ? undefined : Number(m[3]);
  if (port !== undefined && (port < 1 || port > 65535)) return "";
  const local = LOCAL.has(host);
  if (scheme === "http" ? !local : local ? false : !PUBLIC_HOST.test(host)) return "";
  return `${scheme}://${host}${port !== undefined && port !== DEFAULT_PORT[scheme] ? `:${port}` : ""}`;
}

export function addOrigin(list: string[], raw: string): { ok: true; origins: string[] } | { ok: false; message: string } {
  const origin = normalizeOrigin(raw.trim());
  if (!origin) return { ok: false, message: "Escribe la dirección completa de tu sitio, por ejemplo https://app.tu-empresa.com (sin rutas ni comodines)." };
  if (list.includes(origin)) return { ok: false, message: "Ese sitio ya está en la lista." };
  if (list.length >= MAX_ORIGINS) return { ok: false, message: `Máximo ${MAX_ORIGINS} sitios.` };
  return { ok: true, origins: [...list, origin] };
}

const EMPTY: EmbedSettings = { theme: "auto", greeting: "", allowedOrigins: [], updatedAt: null };

/** What the backend sends (`data` of the envelope). Anything odd falls back to "nothing allowed". */
export function parseEmbedSettings(raw: unknown): EmbedSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY };
  const d = raw as Record<string, unknown>;
  return {
    theme: THEMES.some((t) => t.id === d.theme) ? (d.theme as EmbedTheme) : "auto",
    greeting: typeof d.greeting === "string" ? d.greeting : "",
    allowedOrigins: Array.isArray(d.allowed_origins) ? d.allowed_origins.filter((o): o is string => typeof o === "string" && normalizeOrigin(o) === o) : [],
    updatedAt: typeof d.updated_at === "string" ? d.updated_at : null,
  };
}

export const toPayload = (s: EmbedSettings) => ({ theme: s.theme, greeting: s.greeting.trim(), allowed_origins: s.allowedOrigins });

type Wire = { data?: unknown; error?: { code?: string; message?: string; details?: { fields?: string[] } } };

const FIELD_MESSAGE: Record<string, string> = {
  allowed_origins: "La lista de sitios no es válida: usa direcciones https completas, máximo 20.",
  theme: "El tema no es válido.",
  greeting: `El saludo debe tener como máximo ${MAX_GREETING} caracteres.`,
};

async function call(f: typeof fetch, init?: RequestInit): Promise<Outcome<EmbedSettings>> {
  try {
    const res = await f(ENDPOINT, { ...init, headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) }, cache: "no-store" });
    const body = (await res.json().catch(() => null)) as Wire | null;
    if (!res.ok || !body || body.error) {
      const field = body?.error?.details?.fields?.[0];
      return { ok: false, message: (field && FIELD_MESSAGE[field]) || body?.error?.message || "No pude completar la acción." };
    }
    return { ok: true, data: parseEmbedSettings(body.data) };
  } catch {
    return { ok: false, message: "No pude conectar con el servidor." };
  }
}

export const loadEmbedSettings = (f: typeof fetch = fetch) => call(f);
export const saveEmbedSettings = (s: EmbedSettings, f: typeof fetch = fetch) => call(f, { method: "PUT", body: JSON.stringify(toPayload(s)) });
