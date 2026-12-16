/**
 * How the embedded Maker looks and feels: theme, which paths are embed pages, and what the Orb does
 * while the chat works. Pure (no React, no `window`), so it runs under `node --test`.
 */

export type EmbedThemePref = "light" | "dark" | "auto";

/** The company's `theme` from the embed config; anything unknown is "auto". */
export function parseThemePref(v: unknown): EmbedThemePref {
  return v === "light" || v === "dark" ? v : "auto";
}

export function resolveTheme(pref: EmbedThemePref, prefersDark: boolean): "light" | "dark" {
  return pref === "auto" ? (prefersDark ? "dark" : "light") : pref;
}

/**
 * Pages served inside a host's iframe. They run with the default look and never call the console's
 * session endpoints (settings, session): there is no signed-in person there.
 */
export const isEmbedPath = (pathname: string): boolean => pathname === "/embed" || pathname.startsWith("/embed/");

export type OrbState = "idle" | "listening" | "thinking" | "speaking";

/** The Orb thinks while a run is in progress, speaks while its answer streams, and is idle otherwise. */
export function orbStateFor(run: { active: boolean; text: string; waitingForCompany?: boolean } | null): OrbState {
  if (!run?.active) return "idle";
  if (run.waitingForCompany) return "thinking";
  return run.text ? "speaking" : "thinking";
}

/** The short line under "Maker" in the panel header. */
export function statusLine(run: { active: boolean; text: string; waitingForCompany?: boolean } | null, connected: boolean, failed = false): string {
  if (failed) return "Sin conexión";
  if (!connected) return "Conectando…";
  if (!run?.active) return "En línea";
  if (run.waitingForCompany) return "Esperando aprobación de la empresa";
  return run.text ? "Escribiendo…" : "Pensando…";
}

/** The first line Maker says when the conversation is empty: the company's greeting, else its profile subtitle, else ours. */
export const defaultGreeting = "Hola, soy Maker. ¿En qué te puedo ayudar?";
export function greetingOf(greeting: string | null | undefined, subtitle?: string | null): string {
  for (const t of [greeting, subtitle]) if (t && t.trim()) return t.trim();
  return defaultGreeting;
}

/**
 * Where the pointer is relative to the launcher, as the -1..1 range the Orb's eyes take. `rect` is
 * the launcher iframe's box on the host page; far away saturates at the edge.
 */
export function gazeToward(pointer: { x: number; y: number }, rect: { left: number; top: number; width: number; height: number }, reach = 400): { x: number; y: number } {
  const clamp = (n: number) => Math.min(1, Math.max(-1, n));
  return { x: clamp((pointer.x - (rect.left + rect.width / 2)) / reach), y: clamp((pointer.y - (rect.top + rect.height / 2)) / reach) };
}
