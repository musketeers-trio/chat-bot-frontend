"use client";

import { useSyncExternalStore } from "react";
import { ApiError, type ApiFailure, type ApiSuccess } from "./api";
import { ensureCompany } from "./platform";

/**
 * Sign-in for the company console.
 *
 * Follows the backend API standard (`/api/v1`, `{ data, meta }` / `{ error, meta }`).
 * While the backend has no auth yet, NEXT_PUBLIC_API_URL is unset and `login`
 * runs against a local stand-in so the flow can be designed and tested.
 *
 * IMPORTANT (prototype): the stand-in is NOT security. Real sessions must be an
 * httpOnly cookie issued by the backend; what is kept here is only a UI hint
 * (who is signed in), never a token or a password.
 */

export type Role = "super" | "company";
export type Session = { email: string; company: string; role: Role };

/** Where each role lands after signing in. */
export const homeFor = (role: Role) => (role === "super" ? "/admin" : "/empresa");

const API_URL = process.env.NEXT_PUBLIC_API_URL;
// TODO(backend): confirm path, payload and session mechanism (cookie vs token) with the backend team.
const LOGIN_PATH = "/api/v1/auth/login";
const KEY = "cb.session.v1";
const EVENT = "cb-session";

/* ---------- store (UI hint only) ---------- */

let cache: Session | null | undefined;

function read(): Session | null {
  if (cache !== undefined) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Session>) : null;
    cache =
      v && typeof v.email === "string"
        ? { email: v.email, company: typeof v.company === "string" ? v.company : "", role: v.role === "super" ? "super" : "company" }
        : null;
  } catch {
    cache = null;
  }
  return cache;
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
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

/** `undefined` while the browser state is unknown (first render), `null` when signed out. */
export function useSession(): Session | null | undefined {
  return useSyncExternalStore(subscribe, read, () => undefined);
}

function save(session: Session | null) {
  cache = session;
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function logout() {
  save(null);
  // TODO(backend): POST /api/v1/auth/logout to end the server session.
}

/* ---------- login ---------- */

export async function login(input: { email: string; password: string }, signal?: AbortSignal): Promise<Session> {
  const email = input.email.trim();
  const session = API_URL ? await remoteLogin({ ...input, email }, signal) : await localLogin({ ...input, email }, signal);
  // Local stand-in only: a first sign-in from a new company registers it as "pending" review.
  if (!API_URL && session.role === "company") ensureCompany(session.email, session.company);
  save(session);
  return session;
}

async function remoteLogin(input: { email: string; password: string }, signal?: AbortSignal): Promise<Session> {
  const res = await fetch(`${API_URL}${LOGIN_PATH}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  const body = (await res.json().catch(() => null)) as ApiSuccess<{ user: { email: string; role?: string }; tenant?: { name?: string } }> | ApiFailure | null;
  if (!res.ok || !body || "error" in body) {
    const err = body && "error" in body ? body.error : null;
    const message =
      res.status === 401 || res.status === 400
        ? "Correo o contraseña incorrectos."
        : (err?.message ?? "No pudimos conectar. Inténtalo de nuevo.");
    throw new ApiError(err?.code ?? `http_${res.status}`, message);
  }
  return {
    email: body.data.user.email,
    company: body.data.tenant?.name ?? "",
    // TODO(backend): confirm how the role is exposed (user.role?) and its values.
    role: body.data.user.role === "super" ? "super" : "company",
  };
}

/* Local stand-in (prototype only): any valid email with an 8+ character password gets in. */
const FREE_MAIL = /^(gmail|hotmail|outlook|yahoo|icloud|live|proton|protonmail)$/i;

async function localLogin(input: { email: string; password: string }, signal?: AbortSignal): Promise<Session> {
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, 1100);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) || input.password.length < 8) {
    throw new ApiError("invalid_credentials", "Correo o contraseña incorrectos.");
  }
  const domain = input.email.split("@")[1].split(".")[0];
  const company = FREE_MAIL.test(domain) ? "" : domain.charAt(0).toUpperCase() + domain.slice(1);
  // Stand-in rule: the Musk team signs in with an @musk.ai address.
  const role: Role = /@musk\.ai$/i.test(input.email) ? "super" : "company";
  return { email: input.email, company: role === "super" ? "Musk" : company, role };
}
