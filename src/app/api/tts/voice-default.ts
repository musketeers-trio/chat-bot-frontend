/** Default ElevenLabs voice: Gaby · Latin American Spanish, conversational. */
export const DEFAULT_VOICE = "p5EUznrYaWnafKvUkNiR";

let fallback: string | null = null;

/**
 * A voice the account can always use (its own/premade voices work on the
 * free plan; library voices don't). Looked up once and remembered.
 */
export async function accountFallbackVoice(
  key: string,
): Promise<string | null> {
  if (fallback) return fallback;
  const r = await fetch(
    "https://api.elevenlabs.io/v2/voices?page_size=1&voice_type=default",
    {
      headers: { "xi-api-key": key },
      cache: "no-store",
    },
  ).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json()) as { voices?: { voice_id: string }[] };
  fallback = j.voices?.[0]?.voice_id ?? null;
  return fallback;
}

/** Set once ElevenLabs refuses a library voice (free plan): skip straight to the fallback. */
export const libraryBlocked = { value: false };
