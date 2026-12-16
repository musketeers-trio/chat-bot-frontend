import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { generateEmotion, generateFrame, GEN_EMOTIONS, GEN_FRAMES, isPng, type GenEmotion, type GenFrame } from "@/lib/avatar-gen";

/**
 * POST { image: "data:image/png;base64,…", baseMood, emotion | frame } -> { data: { image } }
 * Draws the same character with another expression (emotion), or with the mouth or eyes in another
 * position for talking (frame: closed, open, round, blink). Needs a session (each call costs money),
 * is rate limited per person, and only builds its own prompt. Needs OPENAI_API_KEY on the server;
 * AVATAR_IMAGE_MODEL picks the model (default gpt-image-1).
 *
 * Prototype only: the backend owns this in production (quotas per company, billing, storage).
 */
// No `runtime` export: with cacheComponents on, Next uses Node.js by itself and rejects that option.
export const maxDuration = 120;

const MAX_BODY = 600_000; // bytes of JSON: the browser sends a 512 px PNG
const PER_HOUR = 40;
const hits = new Map<string, number[]>();

const err = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
const isFrame = (v: unknown): v is GenFrame => typeof v === "string" && (GEN_FRAMES as readonly string[]).includes(v);
const isEmotion = (v: unknown): v is GenEmotion => typeof v === "string" && (GEN_EMOTIONS as readonly string[]).includes(v);

export async function POST(req: Request) {
  const session = await auth();
  const who = session?.user?.email;
  if (!who) return err(401, "unauthorized", "Inicia sesión para generar imágenes.");
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return err(501, "not_configured", "La generación de imágenes no está configurada en este servidor.");

  const now = Date.now();
  const recent = (hits.get(who) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= PER_HOUR) return err(429, "rate_limited", `Llegaste al máximo de ${PER_HOUR} imágenes por hora. Inténtalo más tarde.`);

  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) return err(413, "too_large", "La imagen es demasiado grande.");
  let body: { image?: unknown; baseMood?: unknown; emotion?: unknown; frame?: unknown } | null = null;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return err(413, "too_large", "La imagen es demasiado grande.");
    body = JSON.parse(text);
  } catch {
    return err(400, "bad_request", "Petición inválida.");
  }
  const m = typeof body?.image === "string" ? /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body.image) : null;
  const wantsFrame = body?.frame !== undefined;
  if (!m || !isEmotion(body?.baseMood) || (wantsFrame ? !isFrame(body?.frame) || body?.emotion !== undefined : !isEmotion(body?.emotion))) return err(422, "invalid", "Faltan datos o la imagen no es un PNG.");
  const png = new Uint8Array(Buffer.from(m[1], "base64"));
  if (!isPng(png)) return err(422, "not_png", "La imagen no es un PNG válido.");

  hits.set(who, [...recent, now]);
  const model = process.env.AVATAR_IMAGE_MODEL || "gpt-image-1";
  const r = isFrame(body.frame)
    ? await generateFrame({ apiKey, model, png, baseMood: body.baseMood as GenEmotion, frame: body.frame })
    : await generateEmotion({ apiKey, model, png, baseMood: body.baseMood as GenEmotion, emotion: body.emotion as GenEmotion });
  if (!r.ok) return err(r.status, r.code, r.message);
  return NextResponse.json({ data: { image: r.image } }, { headers: { "Cache-Control": "no-store" } });
}
