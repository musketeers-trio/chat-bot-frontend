/** Default ElevenLabs voice: Gaby · Latin American Spanish, conversational. */
export const DEFAULT_VOICE = "p5EUznrYaWnafKvUkNiR";
/** Default man's voice (Adam, ElevenLabs premade: works with any plan and speaks Spanish with eleven_multilingual_v2). Needs no voice lookup, so it also works with a key that cannot list voices. */
export const DEFAULT_VOICE_M = "pNInz6obpgDQGcFmaJgB";

const fallback: { f: string | null; m: string | null; any: string | null } = { f: null, m: null, any: null };
type Voices = { voices?: { voice_id: string; labels?: Record<string, string> | null }[] };

/**
 * A voice the account can always use (its own/premade voices work on the
 * free plan; library voices don't). With a gender it picks a premade voice of
 * that gender, so a woman's character never ends up with a man's voice.
 * Looked up once per gender and remembered.
 */
export async function accountFallbackVoice(
  key: string,
  gender?: "f" | "m",
): Promise<string | null> {
  const slot = gender ?? "any";
  if (fallback[slot]) return fallback[slot];
  const r = await fetch(
    "https://api.elevenlabs.io/v2/voices?page_size=50&voice_type=default",
    {
      headers: { "xi-api-key": key },
      cache: "no-store",
    },
  ).catch(() => null);
  // a key without the voices_read permission cannot list voices: use the known ones
  if (!r?.ok) return gender === "m" ? DEFAULT_VOICE_M : null;
  const list = ((await r.json()) as Voices).voices ?? [];
  const want = gender === "f" ? "female" : gender === "m" ? "male" : null;
  const hit = want ? list.find((v) => v.labels?.gender?.toLowerCase() === want) : list[0];
  fallback[slot] = (hit ?? (want ? null : list[0]))?.voice_id ?? null;
  return fallback[slot];
}

/** Set once ElevenLabs refuses a library voice (free plan): skip straight to the fallback. */
export const libraryBlocked = { value: false };
