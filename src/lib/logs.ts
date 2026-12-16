"use client";

/**
 * API usage logs: one row per call a company's app made to Maker (who, which endpoint, how it went,
 * how long, how many tokens). Never the content of messages or any key. The backend scopes it:
 * a company only sees its own calls, the team sees all of them. Contract: docs/logs-contract.md.
 *
 * Until the backend serves `GET logs/requests`, the screen says so and can show clearly labeled sample data.
 */

import { useCallback, useEffect, useRef, useState } from "react";

export type ApiLog = {
  id: string;
  at: number;
  companyId: string;
  companyName: string;
  keyLabel: string;
  keyLast4: string;
  method: string;
  path: string;
  status: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  provider: string;
  model: string;
  errorCode: string;
  errorMessage: string;
  requestId: string;
};

type Wire = {
  id: string;
  at: string;
  company_id?: string;
  company_name?: string;
  key_label?: string;
  key_last4?: string;
  method: string;
  path: string;
  status: number;
  latency_ms: number;
  input_tokens?: number;
  output_tokens?: number;
  provider?: string;
  model?: string;
  error_code?: string;
  error_message?: string;
  request_id?: string;
};
type Page = { items: Wire[]; next_cursor?: string | null };

const toLog = (w: Wire): ApiLog => ({
  id: w.id,
  at: Date.parse(w.at),
  companyId: w.company_id ?? "",
  companyName: w.company_name ?? "",
  keyLabel: w.key_label ?? "",
  keyLast4: w.key_last4 ?? "",
  method: (w.method || "GET").toUpperCase(),
  path: w.path,
  status: w.status,
  latencyMs: w.latency_ms,
  inputTokens: w.input_tokens ?? 0,
  outputTokens: w.output_tokens ?? 0,
  provider: w.provider ?? "",
  model: w.model ?? "",
  errorCode: w.error_code ?? "",
  errorMessage: w.error_message ?? "",
  requestId: w.request_id ?? "",
});

export type StatusFilter = "all" | "ok" | "error";
export type Period = "1h" | "24h" | "7d";
export const PERIODS: Record<Period, { label: string; ms: number }> = {
  "1h": { label: "Última hora", ms: 3_600_000 },
  "24h": { label: "24 horas", ms: 86_400_000 },
  "7d": { label: "7 días", ms: 7 * 86_400_000 },
};

export type Filters = { period: Period; status: StatusFilter; companyId: string; q: string };

export const statusClass = (n: number): "ok" | "warn" | "error" => (n >= 500 ? "error" : n >= 400 ? "warn" : "ok");

export type Summary = { total: number; errors: number; errorRate: number; p50: number; p95: number; tokens: number };

/** Computed from the rows on screen (the page says so), so it never claims more than it shows. */
export function summarize(rows: ApiLog[]): Summary {
  const lat = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
  const at = (q: number) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(q * lat.length))] : 0);
  const errors = rows.filter((r) => r.status >= 400).length;
  return {
    total: rows.length,
    errors,
    errorRate: rows.length ? errors / rows.length : 0,
    p50: at(0.5),
    p95: at(0.95),
    tokens: rows.reduce((n, r) => n + r.inputTokens + r.outputTokens, 0),
  };
}

/* ---------- loading ---------- */

type State = { rows: ApiLog[]; next: string | null; loading: boolean; more: boolean; error: string; unavailable: boolean; loaded: boolean };
const INITIAL: State = { rows: [], next: null, loading: true, more: false, error: "", unavailable: false, loaded: false };
const PAGE = 50;

function params(f: Filters, cursor?: string): string {
  const q = new URLSearchParams();
  q.set("from", new Date(Date.now() - PERIODS[f.period].ms).toISOString());
  q.set("status", f.status);
  if (f.companyId) q.set("company_id", f.companyId);
  if (f.q.trim()) q.set("q", f.q.trim().slice(0, 80));
  if (cursor) q.set("cursor", cursor);
  q.set("limit", String(PAGE));
  return q.toString();
}

async function fetchPage(f: Filters, cursor?: string): Promise<{ ok: true; page: Page } | { ok: false; status: number }> {
  try {
    const res = await fetch(`/api/backend/logs/requests?${params(f, cursor)}`, { headers: { Accept: "application/json" }, cache: "no-store" });
    const json = (await res.json().catch(() => null)) as { data?: Page; error?: unknown } | null;
    if (!res.ok || !json?.data) return { ok: false, status: res.status };
    return { ok: true, page: json.data };
  } catch {
    return { ok: false, status: 0 };
  }
}

/** Rows for the current filters. `live` refreshes the first page every 10 s. */
export function useApiLogs(filters: Filters, live: boolean) {
  const [state, setState] = useState<State>(INITIAL);
  const seq = useRef(0);
  const { period, status, companyId, q } = filters;

  const load = useCallback(
    async (quiet: boolean) => {
      const mine = ++seq.current;
      if (!quiet) setState((s) => ({ ...s, loading: true, error: "" }));
      const r = await fetchPage({ period, status, companyId, q });
      if (mine !== seq.current) return; // a newer request replaced this one
      if (r.ok) setState({ rows: r.page.items.map(toLog), next: r.page.next_cursor ?? null, loading: false, more: false, error: "", unavailable: false, loaded: true });
      else if (r.status === 404 || r.status === 501) setState({ ...INITIAL, loading: false, unavailable: true, loaded: true });
      else setState((s) => ({ ...s, loading: false, loaded: true, error: r.status === 401 ? "Tu sesión expiró. Inicia sesión de nuevo." : "No pudimos cargar los logs. Inténtalo de nuevo." }));
    },
    [period, status, companyId, q],
  );

  useEffect(() => {
    const t = setTimeout(() => void load(false), q ? 300 : 0); // let the person finish typing a search
    return () => clearTimeout(t);
  }, [load, q]);

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void load(true), 10_000);
    return () => clearInterval(t);
  }, [live, load]);

  const more = useCallback(async () => {
    if (!state.next) return;
    setState((s) => ({ ...s, more: true }));
    const r = await fetchPage({ period, status, companyId, q }, state.next);
    setState((s) => (r.ok ? { ...s, more: false, rows: [...s.rows, ...r.page.items.map(toLog)], next: r.page.next_cursor ?? null } : { ...s, more: false, error: "No pudimos cargar más." }));
  }, [state.next, period, status, companyId, q]);

  return { ...state, reload: () => load(false), loadMore: more };
}

/* ---------- sample data (clearly labeled in the UI) ---------- */

export function sampleLogs(companies: { id: string; name: string }[]): ApiLog[] {
  const cs = companies.length ? companies.slice(0, 4) : [{ id: "demo", name: "Empresa de ejemplo" }];
  const paths: [string, string][] = [
    ["POST", "/conversations/{id}/messages"],
    ["POST", "/conversations"],
    ["GET", "/conversations/{id}/runs/{id}/events"],
    ["GET", "/conversations/{id}"],
  ];
  const bad = [
    { status: 401, code: "invalid_key", msg: "La key no es válida o fue revocada." },
    { status: 429, code: "rate_limited", msg: "Se superó el límite de solicitudes por minuto." },
    { status: 502, code: "provider_error", msg: "El proveedor de IA no respondió." },
    { status: 422, code: "validation_error", msg: "El mensaje está vacío." },
  ];
  const now = Date.now();
  return Array.from({ length: 36 }, (_, i) => {
    const c = cs[i % cs.length];
    const [method, path] = paths[(i * 7) % paths.length];
    const isBad = i % 6 === 4;
    const b = bad[i % bad.length];
    const slow = (i * 37) % 11 === 0;
    return {
      id: `sample-${i}`,
      at: now - i * 4.5 * 60_000 - (i % 5) * 7_000,
      companyId: c.id,
      companyName: c.name,
      keyLabel: i % 2 ? "Producción" : "Web",
      keyLast4: ["4f2a", "9c31", "b07e"][i % 3],
      method,
      path,
      status: isBad ? b.status : method === "POST" && path === "/conversations" ? 201 : 200,
      latencyMs: isBad ? 40 + ((i * 13) % 90) : slow ? 2400 + ((i * 97) % 1500) : 380 + ((i * 53) % 900),
      inputTokens: isBad || method === "GET" ? 0 : 300 + ((i * 41) % 900),
      outputTokens: isBad || method === "GET" ? 0 : 120 + ((i * 67) % 700),
      provider: isBad && b.status === 401 ? "" : "OpenAI",
      model: isBad && b.status === 401 ? "" : "gpt-4o-mini",
      errorCode: isBad ? b.code : "",
      errorMessage: isBad ? b.msg : "",
      requestId: `req_${(1000 + i * 7919).toString(36)}${(i * 104729).toString(36)}`,
    };
  });
}
