"use client";

import { useSyncExternalStore } from "react";

/**
 * Platform data for the two consoles (super admin and company admin):
 * companies and their approval status, platform API keys, the company's own
 * AI-provider key (BYOK), rules and limits, and an activity log.
 *
 * PROTOTYPE: this lives in localStorage so both roles can be tried in one
 * browser. It is NOT where real data lives: companies, keys and rules belong to
 * the backend (tenant-scoped, RLS) and secrets to the key vault.
 *   - API key secrets are shown once and never kept; only prefix + last 4.
 *   - The provider key (BYOK) is never kept either; only provider, model and last 4.
 * TODO(backend): replace every action below with the real endpoints.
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
  google: { label: "Google", models: ["gemini-3-pro", "gemini-3-flash"] },
};

export const DEFAULT_CAP: Limits = { rpm: 300, monthlyTokens: 2_000_000 };
const DEFAULT_LIMITS: Limits = { rpm: 60, monthlyTokens: 500_000 };
const NO_RULES: Rules = { onlyMyBusiness: false, noPrices: false, handoff: false, hidePersonalData: false, extra: "" };

const STORE = "cb.platform.v1";
const EVENT = "cb-platform";
const DAY = 86_400_000;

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
  try {
    const raw = localStorage.getItem(STORE);
    const v = raw ? (JSON.parse(raw) as Platform) : null;
    if (v && Array.isArray(v.companies) && Array.isArray(v.keys) && Array.isArray(v.log)) {
      cache = v;
      return v;
    }
  } catch {}
  cache = seed();
  persist(cache);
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

/** `undefined` on the server and first render. */
export function usePlatform(): Platform | undefined {
  return useSyncExternalStore(subscribe, read, () => undefined);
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
/** Used by the local sign-in stand-in. The real backend answers this on its own. */
/**
 * Where a company lands after signing in: the chat once it is approved (notices wait in the
 * bell); its panel while it is in review, rejected or suspended.
 */
export function companyLanding(email: string): "/" | "/empresa" {
  const c = companyByEmail(read(), email);
  return c?.status === "approved" ? "/" : "/empresa";
}
export const accountExists = (email: string) => companyByEmail(read(), email) !== undefined;
export const keysOf = (p: Platform, companyId: string) => p.keys.filter((k) => k.companyId === companyId);
export const activeKeys = (ks: ApiKey[]) => ks.filter((k) => !k.revokedAt);

/* ---------- company registration ---------- */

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

/**
 * The super admin creates a company directly: it is born approved, with the account that will
 * administer it (its first sign-in is with that email). Optionally issues a first key.
 */
export function createCompanyBySuper(v: { name: string; domain: string; adminEmail: string; keyLabel?: string }):
  | { ok: true; company: Company; secret?: { secret: string; label: string } }
  | { ok: false; message: string } {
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
  const secret = v.keyLabel?.trim() ? createKey(c.id, v.keyLabel, "super") : undefined;
  return { ok: true, company: c, secret: secret ? { secret: secret.secret, label: secret.key.label } : undefined };
}

/* ---------- super admin actions ---------- */

const nameOf = (id: string) => read().companies.find((c) => c.id === id)?.name ?? "la empresa";

/**
 * Approves a company, optionally setting its usage ceiling and issuing a first key.
 * Returns the key secret (shown once to the super admin, who hands it over) when one was issued.
 */
export function approveCompany(id: string, opts?: { cap?: Limits; keyLabel?: string }): { secret: string; label: string } | undefined {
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
  if (opts?.keyLabel?.trim()) {
    const r = createKey(id, opts.keyLabel, "super");
    return { secret: r.secret, label: r.key.label };
  }
}

/** The company has read the notice. */
export const ackCompany = (id: string) => patchCompany(id, (c) => ({ ...c, notice: undefined }));

export const rejectCompany = (id: string, reason: string) =>
  patchCompany(id, (c) => ({ ...c, status: "rejected", decidedAt: Date.now(), reason: reason.trim() }), `Rechazaste a ${nameOf(id)}`);

export const suspendCompany = (id: string, reason: string) =>
  patchCompany(id, (c) => ({ ...c, status: "suspended", decidedAt: Date.now(), reason: reason.trim() }), `Suspendiste a ${nameOf(id)}`);

export const reactivateCompany = (id: string) =>
  patchCompany(id, (c) => ({ ...c, status: "approved", decidedAt: Date.now(), reason: undefined, notice: "reactivated" }), `Reactivaste a ${nameOf(id)}`);

export function setCap(id: string, cap: Limits) {
  patchCompany(
    id,
    (c) => ({ ...c, cap, limits: { rpm: Math.min(c.limits.rpm, cap.rpm), monthlyTokens: Math.min(c.limits.monthlyTokens, cap.monthlyTokens) } }),
    `Cambiaste el tope de ${nameOf(id)}`,
  );
}

/* ---------- keys (both roles) ---------- */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function randomSecret(len = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** Creates a platform API key. The full secret is returned once and never stored. */
export function createKey(companyId: string, label: string, by: "super" | "company"): { key: ApiKey; secret: string } {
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
  return { key, secret };
}

export function revokeKey(id: string, by: "super" | "company") {
  const p = read();
  const k = p.keys.find((x) => x.id === id);
  if (!k) return;
  const who = by === "super" ? "Revocaste" : `${nameOf(k.companyId)} revocó`;
  commit({
    ...p,
    keys: p.keys.map((x) => (x.id === id ? { ...x, revokedAt: Date.now() } : x)),
    log: withLog(p, `${who} la key "${k.label}" de ${nameOf(k.companyId)}`),
  });
}

/* ---------- company actions ---------- */

/** Saves the provider choice. The key itself is NOT kept: only its last 4 characters. */
export function saveByok(companyId: string, v: { provider: Provider; model: string; secret: string }) {
  if (read().companies.find((c) => c.id === companyId)?.status !== "approved") return;
  patchCompany(
    companyId,
    (c) => ({ ...c, byok: { provider: v.provider, model: v.model, last4: v.secret.trim().slice(-4), updatedAt: Date.now() } }),
    `${nameOf(companyId)} conectó su proveedor de IA`,
  );
  // TODO(backend): send v.secret to the key vault (KMS) and keep only a reference.
}

export const removeByok = (companyId: string) =>
  patchCompany(companyId, (c) => ({ ...c, byok: null }), `${nameOf(companyId)} quitó su proveedor de IA`);

export const saveRules = (companyId: string, rules: Rules, limits: Limits) =>
  patchCompany(
    companyId,
    (c) => ({
      ...c,
      rules,
      limits: { rpm: Math.min(limits.rpm, c.cap.rpm), monthlyTokens: Math.min(limits.monthlyTokens, c.cap.monthlyTokens) },
    }),
    `${nameOf(companyId)} actualizó sus reglas y límites`,
  );

/** A rejected company fixes its data and asks again. */
export const resubmitCompany = (companyId: string) =>
  patchCompany(companyId, (c) => ({ ...c, status: "pending", reason: undefined, decidedAt: undefined }), `${nameOf(companyId)} pidió revisión otra vez`);

/** The company edits its own name and website (local demo store). */
export const saveProfile = async (companyId: string, v: { name: string; domain: string }): Promise<boolean> => {
  patchCompany(companyId, (c) => ({ ...c, name: v.name, domain: v.domain }), `${nameOf(companyId)} actualizó su perfil`);
  return true;
};

/* ---------- backend sync ---------- */

type WireCompany = {
  id: string;
  name: string;
  domain: string;
  admin_email: string;
  status: CompanyStatus;
  created_at: string;
  decided_at: string | null;
  reason: string | null;
  notice: "approved" | "reactivated" | null;
  cap: { rpm: number; monthly_tokens: number };
  limits: { rpm: number; monthly_tokens: number };
  rules: { only_my_business: boolean; no_prices: boolean; handoff: boolean; hide_personal_data: boolean; extra: string };
  byok: { provider: Provider; model: string; last4: string; updated_at: string } | null;
};

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : undefined);

/** Maps the backend's company to the console's shape. Exported for tests. */
export function fromWireCompany(w: WireCompany): Company {
  return {
    id: w.id,
    name: w.name,
    domain: w.domain,
    adminEmail: w.admin_email,
    status: w.status,
    createdAt: time(w.created_at) ?? 0,
    ...(w.decided_at ? { decidedAt: time(w.decided_at) } : {}),
    ...(w.reason ? { reason: w.reason } : {}),
    ...(w.notice ? { notice: w.notice } : {}),
    cap: { rpm: w.cap.rpm, monthlyTokens: w.cap.monthly_tokens },
    limits: { rpm: w.limits.rpm, monthlyTokens: w.limits.monthly_tokens },
    rules: {
      onlyMyBusiness: w.rules.only_my_business,
      noPrices: w.rules.no_prices,
      handoff: w.rules.handoff,
      hidePersonalData: w.rules.hide_personal_data,
      extra: w.rules.extra,
    },
    byok: w.byok ? { provider: w.byok.provider, model: w.byok.model, last4: w.byok.last4, updatedAt: time(w.byok.updated_at) ?? 0 } : null,
  };
}

/**
 * With a real backend, the signed-in company comes from it: this replaces the browser copy
 * for that admin email (status, name, limits, rules, AI key). Returns false when the backend
 * is off or did not answer, so the prototype data stays as it was.
 */
export async function syncCompanyFromBackend(): Promise<boolean> {
  let res: Response;
  try {
    res = await fetch("/api/backend/company", { cache: "no-store", headers: { Accept: "application/json" } });
  } catch {
    return false;
  }
  if (!res.ok) return false;
  const wire = ((await res.json().catch(() => null)) as { data?: WireCompany } | null)?.data;
  if (!wire?.admin_email) return false;
  const real = fromWireCompany(wire);
  const p = read();
  const email = real.adminEmail.toLowerCase();
  const others = p.companies.filter((c) => c.id !== real.id && c.adminEmail.toLowerCase() !== email);
  commit({ ...p, companies: [real, ...others] });
  return true;
}
