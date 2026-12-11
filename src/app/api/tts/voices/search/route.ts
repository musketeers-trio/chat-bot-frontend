import { connection } from "next/server";
import { auth } from "@/auth";

/**
 * Voice explorer for the ElevenLabs library: search, filters and pages.
 * The key stays on the server. Every filter is checked against a short whitelist before it is
 * forwarded, so nothing the browser sends reaches ElevenLabs as free text except the search words.
 *
 *   GET /api/tts/voices/search?source=library&q=&language=es&accent=&gender=&age=&use_case=&category=&sort=&page=0
 *   GET /api/tts/voices/search?source=mine&q=&token=   (the account's own voices; pages by token)
 */

const PAGE_SIZE = 24;

const RULES: Record<string, RegExp> = {
  source: /^(library|mine)$/,
  q: /^[\p{L}\p{N} ._'-]{1,60}$/u,
  language: /^[a-z]{2,3}$/,
  accent: /^[a-z -]{2,30}$/,
  gender: /^(female|male|neutral)$/,
  age: /^(young|middle_aged|old)$/,
  use_case: /^[a-z_]{2,40}$/,
  category: /^(professional|high_quality|famous)$/,
  sort: /^(trending|created_date|usage_character_count_1y|cloned_by_count)$/,
  page: /^\d{1,4}$/,
  token: /^[A-Za-z0-9._~=+/-]{1,300}$/,
};

type Voice = {
  id: string;
  name: string;
  description: string;
  previewUrl: string | null;
  gender: string;
  age: string;
  accent: string;
  language: string;
  useCase: string;
  category: string;
  library: boolean;
};

type Shared = {
  voice_id: string;
  name: string;
  gender?: string;
  age?: string;
  accent?: string;
  language?: string;
  descriptive?: string;
  use_case?: string;
  category?: string;
  description?: string;
  preview_url?: string | null;
};
type Own = { voice_id: string; name: string; preview_url?: string | null; category?: string; labels?: Record<string, string> };

const short = (n: string) => n.split(" - ")[0].trim();
const clip = (s: string | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message }, meta: { request_id: null } }, { status });

export async function GET(request: Request) {
  await connection();
  if (!(await auth())?.user?.id) return fail(401, "unauthenticated", "Inicia sesión para continuar.");
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return fail(501, "tts_disabled", "La voz neuronal no está configurada.");

  const incoming = new URL(request.url).searchParams;
  const p: Record<string, string> = {};
  for (const [name, rule] of Object.entries(RULES)) {
    const v = incoming.get(name)?.trim();
    if (v && rule.test(v)) p[name] = v;
  }

  const q = new URLSearchParams();
  let url: string;
  const mine = p.source === "mine";
  if (mine) {
    q.set("page_size", String(PAGE_SIZE));
    q.set("sort", "name");
    q.set("sort_direction", "asc");
    q.set("include_total_count", "true");
    if (p.q) q.set("search", p.q);
    if (p.token) q.set("next_page_token", p.token);
    url = `https://api.elevenlabs.io/v2/voices?${q}`;
  } else {
    q.set("page_size", String(PAGE_SIZE));
    q.set("page", p.page ?? "0");
    q.set("sort", p.sort ?? "trending");
    if (p.q) q.set("search", p.q);
    for (const f of ["language", "accent", "gender", "age", "category"]) if (p[f]) q.set(f, p[f]);
    if (p.use_case) q.set("use_cases", p.use_case);
    url = `https://api.elevenlabs.io/v1/shared-voices?${q}`;
  }

  let res: Response;
  try {
    res = await fetch(url, { headers: { "xi-api-key": key }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  } catch {
    return fail(502, "voices_unreachable", "No pudimos conectar con ElevenLabs. Inténtalo de nuevo.");
  }
  if (res.status === 401 || res.status === 403) return fail(502, "voices_forbidden", "La clave no tiene permiso para leer voces (Voces: lectura).");
  if (res.status === 429) return fail(429, "voices_rate_limited", "ElevenLabs pide esperar un momento. Inténtalo en unos segundos.");
  if (!res.ok) return fail(502, "voices_failed", "ElevenLabs no respondió. Inténtalo de nuevo.");

  const json = (await res.json().catch(() => null)) as
    | { voices?: (Shared | Own)[]; has_more?: boolean; total_count?: number; next_page_token?: string | null }
    | null;
  if (!json) return fail(502, "voices_failed", "ElevenLabs no respondió. Inténtalo de nuevo.");

  const voices: Voice[] = (json.voices ?? []).map((raw) => {
    if (mine) {
      const v = raw as Own;
      const l = v.labels ?? {};
      return {
        id: v.voice_id,
        name: short(v.name),
        description: [l.gender, l.accent, l.descriptive].filter(Boolean).join(" · "),
        previewUrl: v.preview_url ?? null,
        gender: l.gender ?? "",
        age: l.age ?? "",
        accent: l.accent ?? "",
        language: l.language ?? "",
        useCase: l.use_case ?? "",
        category: v.category ?? "",
        library: false,
      };
    }
    const v = raw as Shared;
    return {
      id: v.voice_id,
      name: short(v.name),
      description: clip(v.description, 140) || clip(v.descriptive, 60),
      previewUrl: v.preview_url ?? null,
      gender: v.gender ?? "",
      age: v.age ?? "",
      accent: v.accent ?? "",
      language: v.language ?? "",
      useCase: v.use_case ?? "",
      category: v.category ?? "",
      library: true,
    };
  });

  return Response.json(
    {
      data: { voices, hasMore: !!json.has_more, total: json.total_count ?? null, nextToken: json.next_page_token ?? null },
      meta: { request_id: null },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
