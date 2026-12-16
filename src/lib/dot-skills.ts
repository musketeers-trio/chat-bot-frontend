/** Which of the company's skills a Dot may use. Pure, so it can be tested without the store. */

export const MAX_DOT_SKILLS = 30;

export function toggleSkill(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** Only skills the company still has and keeps switched on can be used by a Dot. */
export function usableSkillIds(ids: string[], catalog: { id: string; enabled: boolean }[]): string[] {
  const on = new Set(catalog.filter((s) => s.enabled).map((s) => s.id));
  return ids.filter((id) => on.has(id));
}

/** Whatever was stored: strings only, no duplicates, at most MAX_DOT_SKILLS. */
export function cleanSkillIds(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const x of v) if (typeof x === "string" && x.length > 0 && x.length <= 40) out.add(x);
  return [...out].slice(0, MAX_DOT_SKILLS);
}
