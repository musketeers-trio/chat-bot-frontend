import type { Company, Platform } from "./platform";

/**
 * What the Maker team reads on "Hoy" about the companies.
 *
 * REAL: everything computed from data the platform already holds (companies, keys): the activation funnel, the
 * time it takes to review a request and the accounts that are stuck.
 * EXAMPLE: usage (tokens, last activity, assistants, MCP health) comes from the backend. Until it exists,
 * `exampleUsage` gives each company a stable made-up reading so the screens can be designed and tested. The UI
 * must always label it "Ejemplo".
 */

const DAY = 86_400_000;

/* ---------- real ---------- */

export type FunnelStep = { id: string; label: string; n: number; pct: number; hint: string };

/** Asked for access → approved → has a live key → has its own AI connected. Each % is over everyone who asked. */
export function activationFunnel(p: Platform): FunnelStep[] {
  const total = p.companies.length;
  const approved = p.companies.filter((c) => c.status === "approved" || c.status === "suspended");
  const live = (c: Company) => p.keys.some((k) => k.companyId === c.id && !k.revokedAt);
  const withKey = approved.filter(live);
  const withAi = withKey.filter((c) => !!c.byok);
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  return [
    { id: "asked", label: "Pidieron", n: total, pct: total ? 100 : 0, hint: "Todas las empresas registradas" },
    { id: "approved", label: "Aprobadas", n: approved.length, pct: pct(approved.length), hint: "Pasaron tu revisión" },
    { id: "key", label: "Con key", n: withKey.length, pct: pct(withKey.length), hint: "Ya pueden conectar su app" },
    { id: "ai", label: "Con su IA", n: withAi.length, pct: pct(withAi.length), hint: "Conectaron su propio proveedor de IA" },
  ];
}

/** Median time (ms) from "asked for access" to the decision, and how long the oldest request has waited. */
export function reviewTime(p: Platform, now = Date.now()): { medianMs: number | null; decided: number; oldestWaitMs: number | null } {
  const spans = p.companies
    .filter((c) => c.decidedAt && c.decidedAt >= c.createdAt)
    .map((c) => (c.decidedAt as number) - c.createdAt)
    .sort((a, b) => a - b);
  const mid = spans.length ? (spans.length % 2 ? spans[(spans.length - 1) / 2] : (spans[spans.length / 2 - 1] + spans[spans.length / 2]) / 2) : null;
  const waits = p.companies.filter((c) => c.status === "pending").map((c) => now - c.createdAt);
  return { medianMs: mid, decided: spans.length, oldestWaitMs: waits.length ? Math.max(...waits) : null };
}

export type Alert = { id: string; companyId: string; level: "high" | "med"; title: string; sub: string };

/** Things that need a nudge, from real data only. */
export function platformAlerts(p: Platform, now = Date.now()): Alert[] {
  const out: Alert[] = [];
  for (const c of p.companies) {
    if (c.status === "pending" && now - c.createdAt > DAY)
      out.push({ id: `stall-${c.id}`, companyId: c.id, level: "high", title: `${c.name} lleva más de un día esperando`, sub: "Una solicitud sin respuesta es una empresa que se enfría." });
    if (c.status === "approved" && now - (c.decidedAt ?? c.createdAt) > 3 * DAY && !p.keys.some((k) => k.companyId === c.id && !k.revokedAt))
      out.push({ id: `nokey-${c.id}`, companyId: c.id, level: "med", title: `${c.name} fue aprobada y no creó su key`, sub: "Escríbele: algo le impide conectar su app." });
    if (c.status === "approved" && c.cap.rpm > 0 && c.limits.rpm / c.cap.rpm >= 0.9)
      out.push({ id: `cap-${c.id}`, companyId: c.id, level: "med", title: `${c.name} usa casi todo su tope de req/min`, sub: "Puede necesitar un tope mayor." });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
}

/* ---------- example (until the backend sends usage) ---------- */

export type Usage = {
  /** Share of the monthly token ceiling already used, 0..130 */
  usedPct: number;
  tokens: number;
  daysSinceActive: number;
  assistants: number;
  mcpServers: number;
  mcpDown: boolean;
};

const hash = (s: string) => Math.imul([...s].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 17), 2654435761) >>> 0;

/** A stable made-up reading per company. Not real: label it as an example wherever it is shown. */
export function exampleUsage(c: Company): Usage {
  const h = hash(c.id);
  const usedPct = [8, 22, 41, 63, 78, 86, 97, 112][h % 8];
  return {
    usedPct,
    tokens: Math.round((c.limits.monthlyTokens * usedPct) / 100),
    daysSinceActive: [0, 1, 2, 3, 6, 12, 18, 24][(h >>> 3) % 8],
    assistants: (h >>> 6) % 7,
    mcpServers: (h >>> 9) % 3,
    mcpDown: (h >>> 12) % 5 === 0,
  };
}

export type Risk = { c: Company; u: Usage; reason: string; next: string };

/** Approved accounts to look after, with the next best action for each (example usage). */
export function atRisk(p: Platform): Risk[] {
  const list: Risk[] = [];
  for (const c of p.companies.filter((x) => x.status === "approved")) {
    const u = exampleUsage(c);
    if (u.mcpDown) list.push({ c, u, reason: "Su servidor MCP no responde", next: "Avísale y revisa el token de su servidor" });
    else if (u.usedPct >= 90) list.push({ c, u, reason: `Gastó el ${Math.min(u.usedPct, 130)}% de su cupo del mes`, next: "Ofrece un cupo mayor antes de que se corte" });
    else if (u.daysSinceActive >= 10) list.push({ c, u, reason: `Sin actividad hace ${u.daysSinceActive} días`, next: "Escríbele para entender qué pasó" });
    else if (u.assistants === 0) list.push({ c, u, reason: "Aún no contrata a su primer asistente", next: "Guíala: la oficina es lo que más retiene" });
  }
  return list.slice(0, 5);
}
