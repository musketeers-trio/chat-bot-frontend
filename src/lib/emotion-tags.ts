import type { EmotionId } from "./avatars";

// Same ids as EMOTION_IDS in avatars.ts, repeated here so this file stays free of browser code and the
// server (the preview route) can import it.
const TAG_IDS: readonly EmotionId[] = ["neutral", "feliz", "sorprendido", "pensativo", "triste", "molesto"];

/**
 * Emotion tags in square brackets, the way a voice agent (ElevenLabs, or any LLM we instruct)
 * marks how it feels: "[feliz] ¡Claro! [pensativo] Déjame revisar…". The Dot reads them to change
 * the avatar's face and never shows them or speaks them.
 *
 * Spanish and English names both work, because voice models tend to write English tags
 * ("[laughs]", "[sad]"). Anything else between brackets ("[pause]") is dropped from the text and
 * leaves the current face as it is.
 */

const ALIAS: Record<string, EmotionId> = {
  neutral: "neutral", normal: "neutral", calm: "neutral", calmado: "neutral", tranquilo: "neutral",
  feliz: "feliz", contento: "feliz", alegre: "feliz", sonrie: "feliz", risa: "feliz", rie: "feliz", happy: "feliz", joy: "feliz", excited: "feliz", laughs: "feliz", laughing: "feliz", smile: "feliz", smiles: "feliz", cheerful: "feliz",
  sorprendido: "sorprendido", sorpresa: "sorprendido", asombro: "sorprendido", surprised: "sorprendido", surprise: "sorprendido", gasps: "sorprendido", wow: "sorprendido", amazed: "sorprendido",
  pensativo: "pensativo", pensando: "pensativo", duda: "pensativo", curioso: "pensativo", thinking: "pensativo", thoughtful: "pensativo", pensive: "pensativo", curious: "pensativo", hmm: "pensativo", hesitant: "pensativo",
  triste: "triste", lamento: "triste", disculpa: "triste", sad: "triste", sorry: "triste", apologetic: "triste", sighs: "triste", crying: "triste", disappointed: "triste",
  molesto: "molesto", enojado: "molesto", serio: "molesto", frustrado: "molesto", angry: "molesto", annoyed: "molesto", frustrated: "molesto", firm: "molesto", irritated: "molesto",
};

const TAG = /\[([^[\]\n]{1,24})\]/g;
const key = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();

export type Segment = { emotion: EmotionId | null; text: string };

/** The emotion a tag names, or null when it is not one of ours. */
export const emotionOfTag = (tag: string): EmotionId | null => ALIAS[key(tag)] ?? null;

/**
 * Splits a reply at its tags. Each piece keeps the emotion set by the last tag before it
 * (null before any tag). A half-written tag at the end ("[fel", while streaming) is held back.
 */
export function splitEmotions(raw: string): Segment[] {
  const out: Segment[] = [];
  let emotion: EmotionId | null = null;
  let last = 0;
  const push = (t: string) => {
    const text = t.trim();
    if (text) out.push({ emotion, text });
  };
  for (const m of raw.matchAll(TAG)) {
    push(raw.slice(last, m.index));
    emotion = emotionOfTag(m[1]) ?? emotion;
    last = m.index + m[0].length;
  }
  push(raw.slice(last).replace(/\[[^\]]*$/, ""));
  return out;
}

/** The reply without any tag: what the person reads and what the voice says. */
export const plainReply = (raw: string) => splitEmotions(raw).map((s) => s.text).join(" ");

/** The face the reply ends with (null when it carries no tag). */
export function lastEmotion(raw: string): EmotionId | null {
  let e: EmotionId | null = null;
  for (const m of raw.matchAll(TAG)) e = emotionOfTag(m[1]) ?? e;
  return e;
}

/** A sample reply with tags, for trying a Dot out. */
export const SAMPLE_REPLY = "[feliz] ¡Hola! Qué gusto verte por aquí. [pensativo] Déjame revisar tu pedido un momento… [sorprendido] ¡Mira, ya llegó a tu ciudad! [triste] Eso sí, el cambio de talla tarda un poco más. [feliz] ¿Te ayudo con algo más?";

/** Instruction for the agent so it writes the tags. The backend adds it when the Dot has emotions on. */
export const EMOTION_INSTRUCTION = `Antes de cada frase escribe, entre corchetes, la emoción con la que la dices: ${TAG_IDS.map((e) => `[${e}]`).join(" ")}. Cambia de etiqueta cuando cambie tu tono. No expliques las etiquetas ni las menciones: solo ponlas.`;
