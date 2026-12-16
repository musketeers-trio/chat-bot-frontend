import { connection } from "next/server";
import { DEFAULT_VOICE, accountFallbackVoice, libraryBlocked } from "./voice-default";

/**
 * Text-to-speech proxy for the prototype. Uses ElevenLabs when
 * ELEVENLABS_API_KEY is set, otherwise OpenAI when OPENAI_API_KEY is set,
 * otherwise reports "disabled" and the browser voice is used.
 *
 * Keeps the provider key on the server (never shipped to the browser) and
 * returns MP3 audio. The frontend measures that audio to move the mouth.
 *
 * Prototype only: the backend team should own the production voice endpoint
 * (quotas, auth, logging). Swap `synthesize` and the UI keeps working.
 */

const MAX_CHARS = 1200;

type Kind = "reply" | "filler" | "poke";
type Tone = "cercano" | "profesional" | "divertido" | "calmado";
const TONES: Tone[] = ["cercano", "profesional", "divertido", "calmado"];

// ElevenLabs: lower stability + higher style = more expressive delivery
const EL_SETTINGS: Record<
  Tone,
  { stability: number; style: number; speed: number }
> = {
  cercano: { stability: 0.42, style: 0.35, speed: 1 },
  profesional: { stability: 0.7, style: 0.1, speed: 1 },
  divertido: { stability: 0.3, style: 0.65, speed: 1.06 },
  calmado: { stability: 0.75, style: 0.15, speed: 0.92 },
};

// OpenAI: tone is described in words
const OA_TONE: Record<Tone, string> = {
  cercano: "cálida, relajada y con una sonrisa en la voz, como un amigo",
  profesional:
    "clara, segura y directa, como una asesora experta, sin perder amabilidad",
  divertido: "con energía, chispa y buen humor, expresiva y juguetona",
  calmado: "pausada, serena y suave, transmitiendo tranquilidad",
};

const provider = () =>
  process.env.ELEVENLABS_API_KEY
    ? "elevenlabs"
    : process.env.OPENAI_API_KEY
      ? "openai"
      : null;

const FALLBACK_MODEL = "eleven_multilingual_v2";
const VOICE_ID = /^[A-Za-z0-9_-]{6,64}$/;

async function synthesize(
  text: string,
  kind: Kind,
  tone: Tone,
  voiceId: string | null,
) {
  if (provider() === "elevenlabs") {
    const voice = voiceId ?? (process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE);
    const st = EL_SETTINGS[tone];
    const call = (model: string) =>
      fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
        method: "POST",
        headers: {
          "xi-api-key": process.env.ELEVENLABS_API_KEY!,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: model,
          language_code: "es",
          voice_settings: {
            stability:
              kind === "filler"
                ? Math.min(0.9, st.stability + 0.15)
                : kind === "poke"
                  ? 0.25
                  : st.stability,
            similarity_boost: 0.75,
            style: kind === "poke" ? Math.max(0.6, st.style) : st.style,
            speed: kind === "filler" ? st.speed * 0.9 : st.speed,
            use_speaker_boost: true,
          },
        }),
      });
    // ELEVENLABS_TTS_MODEL is the one to set (for example eleven_v4_turbo); ELEVENLABS_MODEL is the older name.
    const model = process.env.ELEVENLABS_TTS_MODEL || process.env.ELEVENLABS_MODEL || FALLBACK_MODEL;
    const res = await call(model);
    // A wrong model name or a setting the newer model rejects must not silence the voice: retry once with the safe model.
    if ((res.status === 400 || res.status === 404 || res.status === 422) && model !== FALLBACK_MODEL) {
      console.warn(`[tts] ElevenLabs rejected model "${model}" (${res.status}); retrying with ${FALLBACK_MODEL}.`);
      return call(FALLBACK_MODEL);
    }
    return res;
  }
  const style =
    kind === "filler"
      ? "Es una muletilla mientras piensas: dila suave, pensativa y un poco alargada."
      : kind === "poke"
        ? "Es una exclamación espontánea y graciosa, como un personaje animado al que acaban de pinchar: expresiva, juguetona, con risa si la frase la tiene."
        : `Habla en español latinoamericano neutro, como una persona en una conversación real: ${OA_TONE[tone]}. Ritmo natural con pequeñas pausas; nada de locutor ni de robot.`;
  return fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.TTS_MODEL || "gpt-4o-mini-tts",
      voice: voiceId ?? (process.env.TTS_VOICE || "marin"),
      input: text,
      instructions: style,
      response_format: "mp3",
    }),
  });
}

const fail = (status: number, code: string, message: string) =>
  Response.json(
    { error: { code, message }, meta: { request_id: null } },
    { status },
  );

/** Lets the client know whether neural voice is configured, and which provider. */
export async function GET() {
  await connection(); // read env + provider at request time, never at build
  return Response.json({
    data: { enabled: !!provider(), provider: provider() },
    meta: { request_id: null },
  });
}

export async function POST(request: Request) {
  if (!provider())
    return fail(501, "tts_disabled", "Neural voice is not configured.");

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const text =
    typeof body?.text === "string" ? body.text.trim().slice(0, MAX_CHARS) : "";
  const kind: Kind =
    body?.kind === "filler" || body?.kind === "poke" ? body.kind : "reply";
  const tone: Tone = TONES.includes(body?.tone as Tone)
    ? (body!.tone as Tone)
    : "cercano";
  const voiceId =
    typeof body?.voiceId === "string" && VOICE_ID.test(body.voiceId)
      ? body.voiceId
      : null;
  const gender = body?.gender === "f" || body?.gender === "m" ? body.gender : undefined;
  if (!text) return fail(422, "invalid_text", "text is required.");

  let fellBack = false;
  let chosen = voiceId;
  // already know library voices are refused on this plan: go straight to a usable one
  if (provider() === "elevenlabs" && libraryBlocked.value && (!chosen || chosen === DEFAULT_VOICE)) {
    chosen = await accountFallbackVoice(process.env.ELEVENLABS_API_KEY!, gender);
    fellBack = !!chosen;
  }
  let upstream = await synthesize(text, kind, tone, chosen);
  // Free ElevenLabs plans can't use library voices over the API (402):
  // speak with one of the account's own voices instead of failing.
  if (upstream?.status === 402 && provider() === "elevenlabs") {
    libraryBlocked.value = true;
    const alt = await accountFallbackVoice(process.env.ELEVENLABS_API_KEY!, gender);
    if (alt) {
      upstream = await synthesize(text, kind, tone, alt);
      fellBack = true;
    }
  }
  if (!upstream) return fail(422, "no_voice", "Choose a voice first.");
  if (!upstream.ok || !upstream.body) {
    // Don't forward provider error bodies: they can echo request details.
    return fail(502, "tts_failed", "The voice service did not respond.");
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store",
      ...(fellBack ? { "X-Voice-Fallback": "1" } : {}),
    },
  });
}
