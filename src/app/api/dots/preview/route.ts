import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { EMOTION_INSTRUCTION } from "@/lib/emotion-tags";

/**
 * POST { name, platform, instructions, emotions, message, history[] } -> { data: { reply } }
 * The answer a Dot would give, for the preview in the Dots panel. The prompt is built here from the
 * Dot's own settings, the reply carries emotion tags when `emotions` is on. Needs a session, is
 * rate limited per person and short on purpose. Needs OPENAI_API_KEY; DOT_PREVIEW_MODEL picks the
 * model (default gpt-4o-mini). Without a key it answers 501 and the panel falls back to a demo reply.
 *
 * Prototype only: in production the Dot talks to POST /api/v1/dots/:key/chat on the backend.
 */
export const maxDuration = 30;

const PER_HOUR = 80;
const MAX_BODY = 12_000;
const hits = new Map<string, number[]>();

const err = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function POST(req: Request) {
  const who = (await auth())?.user?.email;
  if (!who) return err(401, "unauthorized", "Inicia sesión para probar el Dot.");
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return err(501, "not_configured", "La respuesta de prueba no está configurada en este servidor.");

  const now = Date.now();
  const recent = (hits.get(who) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= PER_HOUR) return err(429, "rate_limited", "Llegaste al máximo de pruebas por hora.");

  let body: Record<string, unknown> | null = null;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return err(413, "too_large", "El mensaje es demasiado largo.");
    body = JSON.parse(raw);
  } catch {
    return err(400, "bad_request", "Petición inválida.");
  }
  const message = text(body?.message, 500).trim();
  if (!message) return err(422, "invalid", "Escribe un mensaje.");
  const name = text(body?.name, 40).trim() || "Asistente";
  const platform = text(body?.platform, 60).trim();
  const instructions = text(body?.instructions, 1000).trim();
  const emotions = body?.emotions !== false;
  const history = (Array.isArray(body?.history) ? body.history.slice(-8) : [])
    .map((h) => (h && typeof h === "object" ? (h as Record<string, unknown>) : {}))
    .filter((h) => (h.role === "user" || h.role === "assistant") && typeof h.text === "string")
    .map((h) => ({ role: h.role as "user" | "assistant", content: text(h.text, 600) }));

  const system = [
    `Eres «${name}», un asistente que vive dentro de ${platform || "la plataforma de una empresa"}.`,
    "Responde en español, con calidez y en 1 a 3 frases cortas.",
    instructions,
    emotions ? EMOTION_INSTRUCTION : "No uses corchetes ni etiquetas.",
  ]
    .filter(Boolean)
    .join("\n");

  hits.set(who, [...recent, now]);
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.DOT_PREVIEW_MODEL || "gpt-4o-mini", max_tokens: 220, temperature: 0.7, messages: [{ role: "system", content: system }, ...history, { role: "user", content: message }] }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return err(504, "provider_unreachable", "El asistente no respondió a tiempo.");
  }
  if (!res.ok) return err(res.status === 429 ? 429 : 502, "provider_error", "No pudimos obtener la respuesta de prueba.");
  const json = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
  const reply = json?.choices?.[0]?.message?.content?.trim();
  if (!reply) return err(502, "provider_empty", "El asistente no devolvió respuesta.");
  return NextResponse.json({ data: { reply: reply.slice(0, 900) } }, { headers: { "Cache-Control": "no-store" } });
}
