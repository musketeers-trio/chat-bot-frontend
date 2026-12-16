import { parseAppearance, type EmbedAppearance } from "./embed-appearance.ts";

/**
 * Per-company embed configuration, read server-side from the backend with the platform's shared
 * key (`GET /api/v1/embed/companies/:id`, chat-bot docs: embed-config). The key and this endpoint
 * never reach the browser; the /embed page only receives the (public) result.
 *
 * Pure module: the caller injects `fetch` and the credentials, so it runs under `node --test`.
 */

export type EmbedConfig = {
  companyId: string;
  allowedOrigins: string[];
  greeting: string | null;
  theme: string | null;
  /** The company's saved look, validated and completed with defaults. */
  appearance: EmbedAppearance;
};

/** A company id is a URL parameter, not a secret. Anything outside this shape is never looked up. */
const COMPANY_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const isCompanyId = (v: unknown): v is string => typeof v === "string" && COMPANY_ID.test(v);

/**
 * Same rules the backend applies when it stores an origin (`https://host[:port]`, lowercase, no
 * path). Re-checked here because the value ends up inside a response header: a character that
 * could add a directive (`;`, space, quote, wildcard) must never get through.
 */
const ORIGIN = /^https?:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$/;
export const isSafeOrigin = (v: unknown): v is string => typeof v === "string" && v.length <= 255 && ORIGIN.test(v);

export function parseEmbedConfig(body: unknown): EmbedConfig | null {
  const data = (body as { data?: Record<string, unknown> } | null)?.data;
  if (!data || typeof data !== "object") return null;
  if (!isCompanyId(data.company_id) || !Array.isArray(data.allowed_origins)) return null;
  return {
    companyId: data.company_id,
    allowedOrigins: [...new Set(data.allowed_origins.filter(isSafeOrigin))],
    greeting: typeof data.greeting === "string" ? data.greeting : null,
    theme: typeof data.theme === "string" ? data.theme : null,
    appearance: parseAppearance(data.appearance),
  };
}

/** `frame-ancestors` for a company: its origins, or `'none'` with no origins or an unknown company. */
export function frameAncestors(origins: readonly string[] | null | undefined): string {
  const safe = (origins ?? []).filter(isSafeOrigin);
  return `frame-ancestors ${safe.length ? safe.join(" ") : "'none'"}`;
}

export type EmbedConfigSource = {
  base: string;
  key: string;
  fetch: typeof fetch;
  signal?: AbortSignal;
};

/**
 * Reads a company's embed config. Any failure (bad id, unknown company, backend down, bad body)
 * is `null`, which callers treat as "no origins": the page then cannot be framed.
 */
export async function loadEmbedConfig(companyId: unknown, src: EmbedConfigSource): Promise<EmbedConfig | null> {
  if (!isCompanyId(companyId) || !src.key) return null;
  try {
    const res = await src.fetch(`${src.base.replace(/\/$/, "")}/api/v1/embed/companies/${encodeURIComponent(companyId)}`, {
      headers: { Authorization: `Bearer ${src.key}`, Accept: "application/json" },
      cache: "no-store",
      ...(src.signal ? { signal: src.signal } : {}),
    });
    if (!res.ok) return null;
    const config = parseEmbedConfig(await res.json().catch(() => null));
    return config && config.companyId === companyId ? config : null;
  } catch {
    return null;
  }
}
