import type { Tone } from "./settings";

/**
 * What the character says when you poke it: always the same reaction for a
 * given speaking style, so it feels like a consistent personality.
 */
export const POKE: Record<Tone, string> = {
  cercano: "¡Cuidado!",
  divertido: "¡Ey, cuidado!",
  profesional: "Cuidado, por favor.",
  calmado: "Cuidadito…",
};
