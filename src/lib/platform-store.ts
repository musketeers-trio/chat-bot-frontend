/**
 * Reads the platform's stored data without ever losing it. Used by platform.ts.
 *
 * - Nothing stored: start from the demo seed.
 * - Unreadable data: the original text is kept as `backup` and the seed is used.
 * - Readable but incomplete: missing lists become empty, and the demo companies that are
 *   missing are added back. The person's own companies and keys are never removed.
 */

type Entry = { id: string };
type Shape = { companies: Entry[]; keys: unknown[]; log: unknown[] };

export function reconcile<T extends Shape>(raw: string | null, seed: () => T): { platform: T; backup?: string } {
  if (raw === null) return { platform: seed() };
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return { platform: seed(), backup: raw };
  }
  if (!v || typeof v !== "object" || !Array.isArray((v as Shape).companies)) return { platform: seed(), backup: raw };
  const o = v as Partial<Shape> & Shape;
  const base = seed();
  const companies = [...o.companies];
  for (const demo of base.companies) if (!companies.some((c) => c.id === demo.id)) companies.push(demo);
  return { platform: { ...base, ...o, companies, keys: Array.isArray(o.keys) ? o.keys : [], log: Array.isArray(o.log) ? o.log : [] } };
}
