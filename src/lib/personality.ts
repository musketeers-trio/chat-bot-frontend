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

/** Greeting bubble when the app opens; uses your name when you gave one. */
export function helloLine(tone: Tone, user: string, bot: string, christmas = false) {
  const you = user ? `, ${user}` : "";
  if (christmas) return `¡Felices fiestas${you}! Soy ${bot}`;
  return {
    cercano: `¡Holaaa${you}! Soy ${bot}`,
    divertido: `¡Holaaa${you}! Soy ${bot} 👋`,
    profesional: `Hola${you}. Soy ${bot}.`,
    calmado: `Holaaa${you}… soy ${bot}`,
  }[tone];
}
