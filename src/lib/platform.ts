"use client";

import { useSyncExternalStore } from "react";
import { toKey, type BackendKey } from "./console-map";

/**
 * Platform data for the two consoles (super admin and company admin):
 * companies and their approval status, platform API keys, the company's own
 * AI-provider key (BYOK), rules and limits, and an activity log.
 *
 * Everything is read from and written to the backend database through /api/backend/*; nothing is
 * kept in the browser. The screens read an in-memory copy that is refreshed after every change
 * and every few seconds, so a decision made by the other role shows up on its own.
 *   - API key secrets are shown once and never kept; only prefix + last 4.
 *   - The provider key (BYOK) is never kept either; only provider, model and last 4.
 */

export type CompanyStatus = "pending" | "approved" | "rejected" | "suspended";
export type Provider = "openai" | "anthropic" | "google";

export type ApiKey = {
  id: string;
  companyId: string;
  label: string;
  prefix: string;
  last4: string;
  createdAt: number;
  createdBy: "super" | "company";
  revokedAt?: number;
};

export type Rules = { onlyMyBusiness: boolean; noPrices: boolean; handoff: boolean; hidePersonalData: boolean; extra: string };
export type Limits = { rpm: number; monthlyTokens: number };

export type Company = {
  id: string;
  name: string;
  domain: string;
  adminEmail: string;
  status: CompanyStatus;
  createdAt: number;
  decidedAt?: number;
  reason?: string;
  /** What the company has not seen yet after a decision (shown once on its console). */
  notice?: "approved" | "reactivated";
  /** Ceiling set by the platform; the company can only choose lower values. */
  cap: Limits;
  limits: Limits;
  rules: Rules;
  byok: { provider: Provider; model: string; last4: string; updatedAt: number } | null;
};

export type LogEntry = { id: string; at: number; text: string };
export type Platform = { companies: Company[]; keys: ApiKey[]; log: LogEntry[] };

/** Rules owned by the platform. Companies can only add restrictions on top. */
export const GLOBAL_RULES = [
  "Los datos de una empresa nunca se mezclan con los de otra.",
  "No se piden ni se guardan datos de pago.",
  "No se da asesoría médica, legal ni financiera.",
  "Musk indica que es un asistente de IA cuando se lo preguntan.",
];

export const PROVIDERS: Record<Provider, { label: string; models: string[] }> = {
  openai: { label: "OpenAI", models: ["gpt-5", "gpt-5-mini"] },
  anthropic: { label: "Anthropic", models: ["claude-sonnet-5-5", "claude-haiku-5-5"] },
  google: { label: "Google", models: ["gemini-3.5-flash", "gemini-3.8-flash", "gemini-2.5-flash", "gemini-3.1-pro-preview"] },
};

export const DEFAULT_CAP: Limits = { rpm: 300, monthlyTokens: 2_000_000 };

/* ---------- selectors ---------- */

/** One admin per company for now: the account is the exact email. */
export const companyByEmail = (p: Platform, email: string) => p.companies.find((c) => c.adminEmail.toLowerCase() === email.toLowerCase());
export const keysOf = (p: Platform, companyId: string) => p.keys.filter((k) => k.companyId === companyId);
export const activeKeys = (ks: ApiKey[]) => ks.filter((k) => !k.revokedAt);

/** `undefined` until the first read from the backend (and on the server). */
export function usePlatform(): Platform | undefined {
  return useSyncExternalStore(remoteSubscribe, remoteRead, () => undefined);
}


type Secret = { secret: string; label: string };

class ConsoleError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let remote: Platform | undefined;
let remoteJson = "";
let remoteError: string | null = null;
const remoteListeners = new Set<() => void>();
let pollTimer: ReturnType<typeof setInterval> | undefined;

const emit = () => remoteListeners.forEach((l) => l());

function friendly(status: number): string {
  if (status === 401) return "Tu sesión expiró. Inicia sesión de nuevo.";
  if (status === 404) return "No encontramos eso. Puede que ya haya cambiado: recarga la página.";
  if (status === 409) return "Eso ya existe.";
  if (status === 422) return "No se pudo guardar: revisa los datos e inténtalo de nuevo.";
  return "No pudimos conectar con el servidor. Inténtalo de nuevo.";
}

async function callConsole<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/backend/${path}`, {
      method,
      headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
    });
  } catch {
    throw new ConsoleError(0, friendly(0));
  }
  const json = (await res.json().catch(() => null)) as { data?: T; error?: unknown } | null;
  if (!res.ok || !json || json.error) throw new ConsoleError(res.status, friendly(res.status));
  return json.data as T;
}

async function refresh(): Promise<void> {
  try {
    const next = await callConsole<Platform>("GET", "state");
    const json = JSON.stringify(next);
    if (json !== remoteJson) {
      remoteJson = json;
      remote = next;
      emit();
    }
  } catch {
    // A failed background read keeps what is on screen; the next tick tries again.
  }
}

function remoteSubscribe(cb: () => void) {
  remoteListeners.add(cb);
  if (remoteListeners.size === 1) {
    void refresh();
    // Decisions made by the other role show up without reloading.
    pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15_000);
    document.addEventListener("visibilitychange", onVisible);
  }
  return () => {
    remoteListeners.delete(cb);
    if (remoteListeners.size === 0) {
      clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", onVisible);
    }
  };
}

function onVisible() {
  if (document.visibilityState === "visible") void refresh();
}

const remoteRead = () => remote;

/** Forget everything read for the previous person (sign-out, or signing in as someone else). */
/**
 * Where a company lands after signing in: the chat once it is approved (notices wait in the
 * bell); its panel while it is in review, rejected or suspended, or if the state can't be read.
 */
export async function companyLanding(email: string): Promise<"/" | "/empresa"> {
  try {
    const p = await callConsole<Platform>("GET", "state");
    return companyByEmail(p, email)?.status === "approved" ? "/" : "/empresa";
  } catch {
    return "/empresa";
  }
}

export function resetPlatform() {
  remote = undefined;
  remoteJson = "";
  remoteError = null;
  emit();
  if (remoteListeners.size > 0) void refresh();
}

/** A message when the last action failed, `null` otherwise. */
export function usePlatformError(): string | null {
  return useSyncExternalStore(
    (cb) => {
      remoteListeners.add(cb);
      return () => remoteListeners.delete(cb);
    },
    () => remoteError,
    () => null,
  );
}

export function clearPlatformError() {
  remoteError = null;
  emit();
}

/** Runs a change, then re-reads. On failure it shows the message and returns `undefined`. */
async function mutate<T>(fn: () => Promise<T>): Promise<T | undefined> {
  remoteError = null;
  try {
    const result = await fn();
    await refresh();
    return result;
  } catch (err) {
    remoteError = err instanceof ConsoleError ? err.message : friendly(0);
    emit();
    await refresh();
    return undefined;
  }
}

const limitsBody = (l: Limits) => ({ rpm: l.rpm, monthly_tokens: l.monthlyTokens });

const remoteActions = {
  approve: async (id: string, opts?: { cap?: Limits; keyLabel?: string }): Promise<{ ok: boolean; secret?: Secret }> => {
    const r = await mutate<{ secret?: Secret }>(async () => {
      await callConsole("POST", `companies/${id}/approve`, opts?.cap ? { cap: limitsBody(opts.cap) } : {});
      if (!opts?.keyLabel?.trim()) return {};
      const k = await callConsole<{ key: BackendKey; secret: string }>("POST", "keys", { company_id: id, label: opts.keyLabel });
      return { secret: { secret: k.secret, label: k.key.label } };
    });
    return r ? { ok: true, ...(r.secret ? { secret: r.secret } : {}) } : { ok: false };
  },
  createKey: (companyId: string, label: string) =>
    mutate(async () => {
      const k = await callConsole<{ key: BackendKey; secret: string }>("POST", "keys", { company_id: companyId, label });
      return { key: toKey(k.key), secret: k.secret };
    }),
};

/* ---------- the actions the screens call (always promises) ---------- */

/** Runs a change that returns nothing: `true` when it went through. */
const flag = (fn: () => Promise<unknown>): Promise<boolean> => mutate(async () => (await fn(), true)).then(Boolean);

/** `ok` is false when the backend refused (the reason is shown as a banner). */
export const approveCompany = (id: string, opts?: { cap?: Limits; keyLabel?: string }): Promise<{ ok: boolean; secret?: Secret }> =>
  remoteActions.approve(id, opts);

export const createKey = (companyId: string, label: string): Promise<{ key: ApiKey; secret: string } | undefined> =>
  remoteActions.createKey(companyId, label);

export const revokeKey = (id: string): Promise<boolean> => flag(() => callConsole("POST", `keys/${id}/revoke`, {}));

export const ackCompany = (): Promise<boolean> => flag(() => callConsole("POST", "company/acknowledge", {}));

export const rejectCompany = (id: string, reason: string): Promise<boolean> =>
  flag(() => callConsole("POST", `companies/${id}/reject`, { reason }));

export const suspendCompany = (id: string, reason: string): Promise<boolean> =>
  flag(() => callConsole("POST", `companies/${id}/suspend`, { reason }));

export const reactivateCompany = (id: string): Promise<boolean> => flag(() => callConsole("POST", `companies/${id}/reactivate`, {}));

export const setCap = (id: string, cap: Limits): Promise<boolean> => flag(() => callConsole("PUT", `companies/${id}/cap`, { cap: limitsBody(cap) }));

export const saveByok = (v: { provider: Provider; model: string; secret: string }): Promise<boolean> => flag(() => callConsole("PUT", "company/byok", v));

export const removeByok = (): Promise<boolean> => flag(() => callConsole("DELETE", "company/byok"));

export const saveRules = (rules: Rules, limits: Limits): Promise<boolean> =>
  flag(() =>
    callConsole("PUT", "company/rules", {
      rules: {
        only_my_business: rules.onlyMyBusiness,
        no_prices: rules.noPrices,
        handoff: rules.handoff,
        hide_personal_data: rules.hidePersonalData,
        extra: rules.extra,
      },
      limits: limitsBody(limits),
    }),
  );

/** The company edits its own name and website. The sign-in email is not editable here. */
export const saveProfile = (v: { name: string; domain: string }): Promise<boolean> => flag(() => callConsole("PUT", "company/profile", v));

export const resubmitCompany = (): Promise<boolean> => flag(() => callConsole("POST", "company/resubmit", {}));
