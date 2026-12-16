"use client";

import { useSyncExternalStore } from "react";
import { reconcile } from "./platform-store";
import { toKey, type BackendKey } from "./console-map";

/**
 * Platform data for the two consoles (super admin and company admin):
 * companies and their approval status, platform API keys, the company's own
 * AI-provider key (BYOK), rules and limits, and an activity log.
 *
 * Two modes, decided at build time by NEXT_PUBLIC_API_URL (the same switch the sign-in uses):
 *  - REMOTE (backend configured): everything is read from and written to the backend database
 *    through /api/backend/*; nothing is kept in the browser. The screens read an in-memory copy
 *    refreshed after every change and every few seconds, so a decision made by the other role
 *    shows up on its own. This is what production uses.
 *  - LOCAL (no backend): a prototype stored in localStorage so both roles can be tried in one
 *    browser, with demo companies. It is NOT where real data lives.
 * Either way every action below returns a promise, so the screens do not care which mode runs.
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
  "Maker indica que es un asistente de IA cuando se lo preguntan.",
];

export const PROVIDERS: Record<Provider, { label: string; models: string[] }> = {
  openai: { label: "OpenAI", models: ["gpt-5", "gpt-5-mini"] },
  anthropic: { label: "Anthropic", models: ["claude-sonnet-5-5", "claude-haiku-5-5"] },
  google: { label: "Google", models: ["gemini-3.5-flash", "gemini-3.8-flash", "gemini-2.5-flash", "gemini-3.1-pro-preview"] },
};

export const DEFAULT_CAP: Limits = { rpm: 300, monthlyTokens: 2_000_000 };
const DEFAULT_LIMITS: Limits = { rpm: 60, monthlyTokens: 500_000 };
const NO_RULES: Rules = { onlyMyBusiness: false, noPrices: false, handoff: false, hidePersonalData: false, extra: "" };

/** True when a backend is configured: then the database is the only source of truth. */
export const REMOTE = !!process.env.NEXT_PUBLIC_API_URL;

const STORE = "cb.platform.v1";
const EVENT = "cb-platform";
const DAY = 86_400_000;

type Secret = { secret: string; label: string };

/* ---------- seed (so the super admin has something to review) ---------- */

function seed(): Platform {
  const now = Date.now();
  const company = (c: Partial<Company> & Pick<Company, "id" | "name" | "domain" | "adminEmail" | "status">): Company => ({
    createdAt: now - 3 * DAY,
    cap: { ...DEFAULT_CAP },
    limits: { ...DEFAULT_LIMITS },
    rules: { ...NO_RULES },
    byok: null,
    ...c,
  });
  return {
    companies: [
      company({
        id: "c_acme",
        name: "Acme",
        domain: "acme.co",
        adminEmail: "ana@acme.co",
        status: "approved",
        createdAt: now - 21 * DAY,
        decidedAt: now - 20 * DAY,
        byok: { provider: "anthropic", model: "claude-sonnet-5-5", last4: "k3Qa", updatedAt: now - 18 * DAY },
        rules: { ...NO_RULES, onlyMyBusiness: true, hidePersonalData: true },
      }),
      company({ id: "c_nubex", name: "Nubex", domain: "nubex.io", adminEmail: "laura@nubex.io", status: "pending", createdAt: now - 1 * DAY }),
      company({ id: "c_lumo", name: "Lumo", domain: "lumo.app", adminEmail: "diego@lumo.app", status: "pending", createdAt: now - 4 * 3_600_000 }),
      company({
        id: "c_orbita",
        name: "Orbita",
        domain: "orbita.com",
        adminEmail: "sofia@orbita.com",
        status: "rejected",
        createdAt: now - 9 * DAY,
        decidedAt: now - 8 * DAY,
        reason: "No pudimos verificar el dominio de la empresa.",
      }),
      company({
        id: "c_pixel",
        name: "Pixel",
        domain: "pixel.dev",
        adminEmail: "mario@pixel.dev",
        status: "suspended",
        createdAt: now - 40 * DAY,
        decidedAt: now - 2 * DAY,
        reason: "Uso por encima del límite acordado.",
      }),
    ],
    keys: [
      { id: "k_1", companyId: "c_acme", label: "Producción", prefix: "mk_live_", last4: "9fT2", createdAt: now - 19 * DAY, createdBy: "super" },
      { id: "k_2", companyId: "c_acme", label: "Staging", prefix: "mk_live_", last4: "Qw7x", createdAt: now - 7 * DAY, createdBy: "company" },
    ],
    log: [
      { id: "l_1", at: now - 20 * DAY, text: "Aprobaste a Acme" },
      { id: "l_2", at: now - 8 * DAY, text: "Rechazaste a Orbita" },
      { id: "l_3", at: now - 2 * DAY, text: "Suspendiste a Pixel" },
    ],
  };
}

/* ---------- store ---------- */

let cache: Platform | undefined;

function read(): Platform {
  if (cache) return cache;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORE);
  } catch {}
  const r = reconcile(raw, seed);
  cache = r.platform;
  if (r.backup !== undefined) {
    try {
      localStorage.setItem(`${STORE}.backup`, r.backup);
    } catch {}
  }
  if (JSON.stringify(cache) !== raw) persist(cache);
  return cache;
}

function persist(p: Platform) {
  try {
    localStorage.setItem(STORE, JSON.stringify(p));
  } catch {}
}

function commit(next: Platform) {
  cache = next;
  persist(next);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORE) {
      cache = undefined;
      cb();
    }
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}


/** `undefined` until the first read (and on the server). */
export function usePlatform(): Platform | undefined {
  return useSyncExternalStore(REMOTE ? remoteSubscribe : subscribe, REMOTE ? remoteRead : read, () => undefined);
}

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
const withLog = (p: Platform, text: string): LogEntry[] => [{ id: uid("l"), at: Date.now(), text }, ...p.log].slice(0, 60);

function patchCompany(id: string, fn: (c: Company) => Company, logText?: string) {
  const p = read();
  commit({
    ...p,
    companies: p.companies.map((c) => (c.id === id ? fn(c) : c)),
    log: logText ? withLog(p, logText) : p.log,
  });
}

/* ---------- selectors ---------- */

/** One admin per company for now: the account is the exact email. */
export const companyByEmail = (p: Platform, email: string) => p.companies.find((c) => c.adminEmail.toLowerCase() === email.toLowerCase());
export const keysOf = (p: Platform, companyId: string) => p.keys.filter((k) => k.companyId === companyId);
export const activeKeys = (ks: ApiKey[]) => ks.filter((k) => !k.revokedAt);
/** Used by the local sign-in stand-in only. With a backend, the backend answers this on its own. */
export const accountExists = (email: string) => companyByEmail(read(), email) !== undefined;

/* ---------- remote mode (the backend database) ---------- */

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

/**
 * Where a company lands after signing in: always its panel (the chat is an area inside it,
 * and notices about approval wait in the bell).
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function companyLanding(_email: string): Promise<"/empresa"> {
  return "/empresa";
}

export function resetPlatform() {
  if (!REMOTE) {
    cache = undefined;
    return;
  }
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


const remoteFlag = (fn: () => Promise<unknown>): Promise<boolean> => mutate(async () => (await fn(), true)).then(Boolean);

/* ---------- local mode (prototype in this browser) ---------- */

/** Registration: creates the company as "pending" review. */
export function createCompany(email: string, name: string): Company {
  const p = read();
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  const c: Company = {
    id: uid("c"),
    name: name.trim(),
    domain,
    adminEmail: email,
    status: "pending",
    createdAt: Date.now(),
    cap: { ...DEFAULT_CAP },
    limits: { ...DEFAULT_LIMITS },
    rules: { ...NO_RULES },
    byok: null,
  };
  commit({ ...p, companies: [c, ...p.companies], log: withLog(p, `${c.name} pidió acceso`) });
  return c;
}

/** Design-only sign-in (NEXT_PUBLIC_DEMO_LOGIN): makes sure the email has an approved company in this browser. */
export function ensureDemoCompany(email: string): void {
  const p = read();
  const e = email.trim().toLowerCase();
  if (p.companies.some((c) => c.adminEmail.toLowerCase() === e)) return;
  const c = createCompany(email, "Mi empresa");
  const q = read();
  commit({ ...q, companies: q.companies.map((x) => (x.id === c.id ? { ...x, status: "approved" as const } : x)) });
}

const nameOf = (id: string) => read().companies.find((c) => c.id === id)?.name ?? "la empresa";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function randomSecret(len = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/**
 * Demo mode only: the secrets of keys created in this browser stay in this browser so "Copiar" keeps working.
 * With a backend the secret has to come from the backend (GET keys/:id/secret, see docs/backend-pending.md).
 */
const SECRETS_KEY = "cb.keysecrets.v1";
function secretStash(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(SECRETS_KEY) ?? "{}");
    return raw && typeof raw === "object" ? (raw as Record<string, string>) : {};
  } catch {
    return {};
  }
}
function stashSecret(id: string, secret: string | null) {
  try {
    const all = secretStash();
    if (secret === null) delete all[id];
    else all[id] = secret;
    localStorage.setItem(SECRETS_KEY, JSON.stringify(all));
  } catch {}
}

function localCreateKey(companyId: string, label: string, by: "super" | "company"): { key: ApiKey; secret: string } {
  if (read().companies.find((c) => c.id === companyId)?.status !== "approved") throw new Error("La empresa no está activa.");
  const secret = "mk_live_" + randomSecret();
  const key: ApiKey = {
    id: uid("k"),
    companyId,
    label: label.trim() || "Sin nombre",
    prefix: "mk_live_",
    last4: secret.slice(-4),
    createdAt: Date.now(),
    createdBy: by,
  };
  const p = read();
  const who = by === "super" ? "Emitiste" : `${nameOf(companyId)} creó`;
  commit({ ...p, keys: [key, ...p.keys], log: withLog(p, `${who} la key "${key.label}" para ${nameOf(companyId)}`) });
  stashSecret(key.id, secret);
  return { key, secret };
}

function localApprove(id: string, opts?: { cap?: Limits; keyLabel?: string }): { ok: boolean; secret?: Secret } {
  patchCompany(
    id,
    (c) => {
      const cap = opts?.cap ?? c.cap;
      return {
        ...c,
        status: "approved",
        decidedAt: Date.now(),
        reason: undefined,
        notice: "approved",
        cap,
        limits: { rpm: Math.min(c.limits.rpm, cap.rpm), monthlyTokens: Math.min(c.limits.monthlyTokens, cap.monthlyTokens) },
      };
    },
    `Aprobaste a ${nameOf(id)}`,
  );
  if (!opts?.keyLabel?.trim()) return { ok: true };
  const r = localCreateKey(id, opts.keyLabel, "super");
  return { ok: true, secret: { secret: r.secret, label: r.key.label } };
}

/**
 * The super admin creates a company directly: it is born approved, with the account that will
 * administer it (its first sign-in is with that email). Optionally issues a first key.
 * Local mode only: the backend has no endpoint for this yet (see docs/backend-pending.md).
 */
export function createCompanyBySuper(v: { name: string; domain: string; adminEmail: string; keyLabel?: string }):
  | { ok: true; company: Company; secret?: Secret }
  | { ok: false; message: string } {
  if (REMOTE) return { ok: false, message: "Crear una empresa desde aquí estará disponible cuando el servidor lo permita. Por ahora la empresa pide acceso desde Registro y tú la apruebas." };
  const p = read();
  const name = v.name.replace(/\s+/g, " ").trim();
  const email = v.adminEmail.trim().toLowerCase();
  const domain = v.domain.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "");
  if (name.length < 2 || name.length > 60) return { ok: false, message: "El nombre necesita entre 2 y 60 caracteres." };
  if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain)) return { ok: false, message: "Escribe el sitio web, por ejemplo acme.com." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: "El correo del administrador no parece válido." };
  if (companyByEmail(p, email)) return { ok: false, message: "Ese correo ya administra otra empresa." };
  if (p.companies.some((c) => c.name.toLowerCase() === name.toLowerCase())) return { ok: false, message: "Ya existe una empresa con ese nombre." };
  const now = Date.now();
  const c: Company = {
    id: uid("c"),
    name,
    domain,
    adminEmail: email,
    status: "approved",
    createdAt: now,
    decidedAt: now,
    notice: "approved",
    cap: { ...DEFAULT_CAP },
    limits: { ...DEFAULT_LIMITS },
    rules: { ...NO_RULES },
    byok: null,
  };
  commit({ ...p, companies: [c, ...p.companies], log: withLog(p, `Creaste a ${name}`) });
  const secret = v.keyLabel?.trim() ? localCreateKey(c.id, v.keyLabel, "super") : undefined;
  return { ok: true, company: c, secret: secret ? { secret: secret.secret, label: secret.key.label } : undefined };
}

/* ---------- the actions the screens call (always promises, in either mode) ---------- */

/** `ok` is false when the backend refused (the reason is shown as a banner). */
export const approveCompany = async (id: string, opts?: { cap?: Limits; keyLabel?: string }): Promise<{ ok: boolean; secret?: Secret }> =>
  REMOTE ? remoteActions.approve(id, opts) : localApprove(id, opts);

/**
 * The full secret of an active key, to copy it again later. Needs the backend to keep it recoverable
 * (encrypted, never hashed-only); without that it answers with a message instead of the secret.
 */
export const revealKey = async (id: string): Promise<{ ok: true; secret: string } | { ok: false; message: string }> => {
  if (REMOTE) {
    try {
      const r = await callConsole<{ secret?: string }>("GET", `keys/${id}/secret`);
      if (typeof r?.secret === "string" && r.secret) return { ok: true, secret: r.secret };
    } catch {}
    return { ok: false, message: "Tu servidor aún no permite recuperar esta key. Si la perdiste, crea una nueva." };
  }
  const s = secretStash()[id];
  return s ? { ok: true, secret: s } : { ok: false, message: "Esta key se creó antes de poder recuperarla. Crea una nueva si la necesitas." };
};

/** Creates a platform API key. */
export const createKey = async (companyId: string, label: string, by: "super" | "company" = "company"): Promise<{ key: ApiKey; secret: string } | undefined> => {
  if (REMOTE) return remoteActions.createKey(companyId, label);
  try {
    return localCreateKey(companyId, label, by);
  } catch {
    return undefined;
  }
};

export const revokeKey = async (id: string, by: "super" | "company" = "company"): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("POST", `keys/${id}/revoke`, {}));
  const p = read();
  const k = p.keys.find((x) => x.id === id);
  if (!k) return false;
  stashSecret(id, null); // a revoked key can't be copied any more
  const who = by === "super" ? "Revocaste" : `${nameOf(k.companyId)} revocó`;
  commit({
    ...p,
    keys: p.keys.map((x) => (x.id === id ? { ...x, revokedAt: Date.now() } : x)),
    log: withLog(p, `${who} la key "${k.label}" de ${nameOf(k.companyId)}`),
  });
  return true;
};

/** The company has read the notice. */
export const ackCompany = async (id: string): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("POST", "company/acknowledge", {}));
  patchCompany(id, (c) => ({ ...c, notice: undefined }));
  return true;
};

export const rejectCompany = async (id: string, reason: string): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("POST", `companies/${id}/reject`, { reason }));
  patchCompany(id, (c) => ({ ...c, status: "rejected", decidedAt: Date.now(), reason: reason.trim() }), `Rechazaste a ${nameOf(id)}`);
  return true;
};

export const suspendCompany = async (id: string, reason: string): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("POST", `companies/${id}/suspend`, { reason }));
  patchCompany(id, (c) => ({ ...c, status: "suspended", decidedAt: Date.now(), reason: reason.trim() }), `Suspendiste a ${nameOf(id)}`);
  return true;
};

export const reactivateCompany = async (id: string): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("POST", `companies/${id}/reactivate`, {}));
  patchCompany(id, (c) => ({ ...c, status: "approved", decidedAt: Date.now(), reason: undefined, notice: "reactivated" }), `Reactivaste a ${nameOf(id)}`);
  return true;
};

export const setCap = async (id: string, cap: Limits): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("PUT", `companies/${id}/cap`, { cap: limitsBody(cap) }));
  patchCompany(
    id,
    (c) => ({ ...c, cap, limits: { rpm: Math.min(c.limits.rpm, cap.rpm), monthlyTokens: Math.min(c.limits.monthlyTokens, cap.monthlyTokens) } }),
    `Cambiaste el tope de ${nameOf(id)}`,
  );
  return true;
};

/** Saves the provider choice. The key itself is NOT kept in the browser: with a backend it goes to the key vault. */
export const saveByok = async (companyId: string, v: { provider: Provider; model: string; secret: string }): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("PUT", "company/byok", v));
  if (read().companies.find((c) => c.id === companyId)?.status !== "approved") return false;
  patchCompany(
    companyId,
    (c) => ({ ...c, byok: { provider: v.provider, model: v.model, last4: v.secret.trim().slice(-4), updatedAt: Date.now() } }),
    `${nameOf(companyId)} conectó su proveedor de IA`,
  );
  return true;
};

export const removeByok = async (companyId: string): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("DELETE", "company/byok"));
  patchCompany(companyId, (c) => ({ ...c, byok: null }), `${nameOf(companyId)} quitó su proveedor de IA`);
  return true;
};

export const saveRules = async (companyId: string, rules: Rules, limits: Limits): Promise<boolean> => {
  if (REMOTE) {
    return remoteFlag(() =>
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
  }
  patchCompany(
    companyId,
    (c) => ({
      ...c,
      rules,
      limits: { rpm: Math.min(limits.rpm, c.cap.rpm), monthlyTokens: Math.min(limits.monthlyTokens, c.cap.monthlyTokens) },
    }),
    `${nameOf(companyId)} actualizó sus reglas y límites`,
  );
  return true;
};

/** A rejected company fixes its data and asks again. */
export const resubmitCompany = async (companyId: string): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("POST", "company/resubmit", {}));
  patchCompany(companyId, (c) => ({ ...c, status: "pending", reason: undefined, decidedAt: undefined }), `${nameOf(companyId)} pidió revisión otra vez`);
  return true;
};

/** The company edits its own name and website. The sign-in email is not editable here. */
export const saveProfile = async (companyId: string, v: { name: string; domain: string }): Promise<boolean> => {
  if (REMOTE) return remoteFlag(() => callConsole("PUT", "company/profile", v));
  patchCompany(companyId, (c) => ({ ...c, name: v.name, domain: v.domain }), `${nameOf(companyId)} actualizó su perfil`);
  return true;
};
