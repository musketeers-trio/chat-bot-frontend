/**
 * Draws an avatar with another facial expression, keeping the same character (server side).
 * Uses an image-editing model through the OpenAI Images API. The provider key never leaves the
 * server and the prompt is built here, never taken from the browser.
 *
 * PROTOTYPE: the production version belongs to the backend (per-company quotas, billing, storage).
 * See docs/backend-pending.md, "Avatares".
 */

export const GEN_EMOTIONS = ["neutral", "feliz", "sorprendido", "pensativo", "triste", "molesto"] as const;
export type GenEmotion = (typeof GEN_EMOTIONS)[number];

const LOOK: Record<GenEmotion, string> = {
  neutral: "a calm, neutral expression: relaxed eyes and a relaxed, closed mouth",
  feliz: "a joyful expression: bright happy eyes and a wide, open smile",
  sorprendido: "a surprised expression: wide open eyes, raised eyebrows and a small round open mouth",
  pensativo: "a thoughtful expression: eyes glancing up and to one side, a slightly pursed closed mouth, a curious look",
  triste: "a sad expression: drooping eyes, eyebrows tilted up in the middle, a downturned mouth",
  molesto: "an angry, annoyed expression: furrowed eyebrows, narrowed eyes and a frowning mouth",
};

export function buildPrompt(base: GenEmotion, target: GenEmotion): string {
  return [
    "Edit this character illustration.",
    `Its current expression is ${LOOK[base]}.`,
    `Change ONLY the facial expression to ${LOOK[target]}.`,
    "Keep the exact same character: the same species or identity, colors, markings, art style, line work, proportions, outfit, pose, camera angle and framing.",
    "Keep the background fully transparent. Do not add text, symbols, props, effects or new objects. Output one image.",
  ].join(" ");
}

/**
 * Animation frames for talking: the same character with the mouth or eyes in another position.
 * The browser swaps them in step with the voice (see FrameStack). Only the mouth or the eyes change.
 */
export const GEN_FRAMES = ["closed", "open", "round", "blink"] as const;
export type GenFrame = (typeof GEN_FRAMES)[number];

const FRAME_LOOK: Record<GenFrame, string> = {
  closed: "the mouth fully closed in a gentle, relaxed closed-lip shape (the rest of the face unchanged)",
  open: "the mouth open fairly wide, as if saying the vowel 'ah', showing the inside of the mouth (the rest of the face unchanged)",
  round: "the lips pushed into a small rounded shape, as if saying the vowel 'oh' (the rest of the face unchanged)",
  blink: "both eyes gently closed, as in a blink, with the mouth exactly as it is now",
};

export function buildFramePrompt(base: GenEmotion, frame: GenFrame): string {
  return [
    "Edit this character illustration to make an animation frame.",
    `Its current expression is ${LOOK[base]}.`,
    `Change ONLY this: ${FRAME_LOOK[frame]}.`,
    "Everything else must stay identical: the same character, colors, markings, art style, line work, proportions, outfit, pose, camera angle, size and exact position in the frame.",
    "Keep the background fully transparent. Do not add text, symbols, props, effects or new objects. Output one image.",
  ].join(" ");
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const isPng = (b: Uint8Array) => PNG_SIGNATURE.every((x, i) => b[i] === x);

export type GenResult = { ok: true; image: string } | { ok: false; status: number; code: string; message: string };

type EditOpts = {
  apiKey: string;
  model: string;
  png: Uint8Array;
  prompt: string;
  fetchImpl?: typeof fetch;
};
type Opts = {
  apiKey: string;
  model: string;
  png: Uint8Array;
  baseMood: GenEmotion;
  emotion: GenEmotion;
  fetchImpl?: typeof fetch;
};

const fail = (status: number, code: string, message: string): GenResult => ({ ok: false, status, code, message });

export const generateEmotion = ({ baseMood, emotion, ...rest }: Opts) => editImage({ ...rest, prompt: buildPrompt(baseMood, emotion) });

/** Draws the same character with the mouth or eyes in another position (one animation frame). */
export const generateFrame = ({ baseMood, frame, ...rest }: Omit<Opts, "emotion"> & { frame: GenFrame }) => editImage({ ...rest, prompt: buildFramePrompt(baseMood, frame) });

async function editImage({ apiKey, model, png, prompt, fetchImpl = fetch }: EditOpts): Promise<GenResult> {
  const send = async (extras: boolean) => {
    const form = new FormData();
    form.append("model", model);
    form.append("prompt", prompt);
    form.append("image", new Blob([png as BlobPart], { type: "image/png" }), "avatar.png");
    form.append("size", "1024x1024");
    form.append("background", "transparent");
    form.append("output_format", "png");
    form.append("n", "1");
    if (extras) form.append("input_fidelity", "high"); // keeps the character's details closer to the original
    return fetchImpl("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: AbortSignal.timeout(110_000) });
  };

  let res: Response;
  try {
    res = await send(true);
    // some models do not know the optional parameter: try once without it
    if (res.status === 400) {
      const text = await res.clone().text();
      if (/input_fidelity|unknown parameter|unrecognized/i.test(text)) res = await send(false);
    }
  } catch {
    return fail(504, "provider_unreachable", "El generador de imágenes no respondió a tiempo. Inténtalo otra vez.");
  }

  if (res.status === 401 || res.status === 403) return fail(502, "provider_auth", "El servidor no pudo autenticarse con el generador de imágenes.");
  if (res.status === 429) return fail(429, "provider_busy", "El generador está ocupado o sin cupo. Inténtalo en un momento.");
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    if (body?.error?.code === "moderation_blocked") return fail(422, "moderation", "El generador no aceptó esta imagen. Prueba con otra.");
    return fail(502, "provider_error", "El generador de imágenes no pudo completar la imagen.");
  }
  const body = (await res.json().catch(() => null)) as { data?: { b64_json?: string }[] } | null;
  const b64 = body?.data?.[0]?.b64_json;
  if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return fail(502, "provider_empty", "El generador no devolvió una imagen.");
  return { ok: true, image: `data:image/png;base64,${b64}` };
}
