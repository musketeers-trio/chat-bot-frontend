import { connection } from "next/server";
import { auth } from "@/auth";
import { DEFAULT_VOICE, DEFAULT_VOICE_M } from "../voice-default";

/**
 * The two voices the office characters use for their little exclamations ("¡Heyyy!"): one woman, one man.
 * ELEVENLABS_OFFICE_VOICE_F / ELEVENLABS_OFFICE_VOICE_M choose them; without those, the woman is Gaby and the man
 * is the first Latin American man in the library. The key stays on the server; the browser only gets two voice ids.
 */
const ID = /^[A-Za-z0-9_-]{6,64}$/;
let man: string | null = null;

export async function GET() {
  await connection();
  const meta = { request_id: null };
  if (!(await auth())?.user) return Response.json({ error: { code: "unauthenticated", message: "Inicia sesión para continuar." }, meta }, { status: 401 });
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return Response.json({ data: { female: null, male: null }, meta });
  const env = (v: string | undefined) => (v && ID.test(v) ? v : null);
  const female = env(process.env.ELEVENLABS_OFFICE_VOICE_F) ?? DEFAULT_VOICE;
  let male = env(process.env.ELEVENLABS_OFFICE_VOICE_M) ?? man;
  if (!male) {
    // library lookup needs the voices_read permission; without it (or with no hit) use the premade man's voice, never the synthetic one
    const r = await fetch("https://api.elevenlabs.io/v1/shared-voices?language=es&accent=latin%20american&gender=male&page_size=5", { headers: { "xi-api-key": key }, cache: "no-store" }).catch(() => null);
    const j = r?.ok ? ((await r.json()) as { voices?: { voice_id: string }[] }) : null;
    male = j?.voices?.find((v) => ID.test(v.voice_id))?.voice_id ?? DEFAULT_VOICE_M;
    man = male;
  }
  return Response.json({ data: { female, male }, meta });
}
