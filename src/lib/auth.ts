"use client";

import { useMemo } from "react";
import { getSession, signIn, signOut, useSession as useAuthSession } from "next-auth/react";
import { ApiError, type ApiFailure, type ApiSuccess } from "./api";
import { accountExists, companyLanding, createCompany, ensureDemoCompany, resetPlatform } from "./platform";
import { flushSettings, forgetSettings } from "./settings";
import { resetConversations } from "./conversations";

/**
 * Sign-in for the company console.
 *
 * With a backend (NEXT_PUBLIC_API_URL) accounts live in its database: Auth.js checks the
 * credentials server-side (src/auth.ts) and sign-up goes through /api/register. Without one,
 * `login` and `register` run against a local stand-in (the companies live in this browser) so
 * the flow can be designed and tested.
 *
 * The session is an encrypted httpOnly cookie handled by Auth.js (see src/auth.ts):
 * nothing about it is stored in the browser and its JavaScript cannot read it.
 * The demo stand-in is NOT security; the backend must check every call.
 */

export type Role = "super" | "company";
export type Session = { email: string; company: string; role: Role };

/** The role's panel */
export const homeFor = (role: Role) => (role === "super" ? "/admin" : "/empresa");
/** Where to go after signing in: super admins to their panel, live companies straight to the chat */
export const landingFor = async (s: { role: Role; email: string }): Promise<string> => (s.role === "super" ? "/admin" : companyLanding(s.email));


const API_URL = process.env.NEXT_PUBLIC_API_URL;

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

/* ---------- session (encrypted cookie, read through Auth.js) ---------- */

/** `undefined` while it is loading, `null` when signed out. */
export function useSession(): Session | null | undefined {
  const { data, status } = useAuthSession();
  const u = data?.user;
  const email = u?.email;
  const company = u?.company ?? "";
  const role: Role = u?.role === "super" ? "super" : "company";
  // Stable identity: consumers compare sessions between renders (a new object each time would loop).
  const session = useMemo<Session | null>(() => (email ? { email, company, role } : null), [email, company, role]);
  return status === "loading" ? undefined : session;
}

export async function logout() {
  // TODO(backend): POST /api/v1/auth/logout to end the server session too.
  await flushSettings();
  await signOut({ redirect: false });
  resetPlatform();
  forgetSettings();
  resetConversations();
}

/** Signs in through Auth.js and returns the session the encrypted cookie now holds. */
async function startSession(input: { email: string; password: string; company?: string }): Promise<Session> {
  const res = await signIn("credentials", { ...input, redirect: false });
  if (!res || res.error) {
    // `code` is "invalid_credentials" for a wrong login; anything else means the server could not decide.
    throw res?.code === "invalid_credentials"
      ? new ApiError("invalid_credentials", "Correo o contraseña incorrectos.")
      : res?.code === "rate_limited"
        ? new ApiError("rate_limited", "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.")
        : new ApiError("unavailable", "No pudimos conectar. Inténtalo de nuevo.");
  }
  const s = await getSession();
  if (!s?.user?.email) throw new ApiError("unavailable", "No pudimos conectar. Inténtalo de nuevo.");
  // nothing read for a previous person may be shown to this one
  resetPlatform();
  forgetSettings();
  resetConversations();
  return { email: s.user.email, company: s.user.company ?? "", role: s.user.role === "super" ? "super" : "company" };
}

/* ---------- login ---------- */

export async function login(input: { email: string; password: string }, signal?: AbortSignal): Promise<Session> {
  const email = input.email.trim();
  if (!API_URL) {
    // Demo: the companies live in this browser, so the "does the account exist?" check is here.
    await sleep(1100, signal);
    const isTeam = /@musk\.ai$/i.test(email);
    const designOnly = process.env.NEXT_PUBLIC_DEMO_LOGIN === "1" && process.env.NODE_ENV !== "production";
    if (designOnly) ensureDemoCompany(email);
    if (!designOnly && !isTeam && !accountExists(email)) throw new ApiError("invalid_credentials", "Correo o contraseña incorrectos.");
  }
  return startSession({ email, password: input.password });
}

/**
 * Registration ("Solicitar acceso"): creates the company admin account. The company
 * then waits for the Maker team's approval. Signs the person in so they see their status.
 * TODO(backend): decide if the email must be verified first.
 */

export async function register(input: { company: string; email: string; password: string }, signal?: AbortSignal): Promise<Session> {
  const data = { ...input, email: input.email.trim(), company: input.company.trim() };
  if (API_URL) await remoteRegister(data, signal);
  else await localRegister(data, signal);
  return startSession({ email: data.email, password: data.password, company: data.company });
}

/* Demo stand-in (prototype only, not security): the company is created in this browser. */
async function localRegister(input: { company: string; email: string; password: string }, signal?: AbortSignal): Promise<void> {
  await sleep(1100, signal);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) || input.company.length < 2 || input.password.length < 8) {
    throw new ApiError("invalid_input", "Revisa los datos: la contraseña necesita al menos 8 caracteres.");
  }
  if (/@musk\.ai$/i.test(input.email)) throw new ApiError("reserved", "Ese correo es del equipo de Maker. Usa el correo de tu empresa.");
  if (accountExists(input.email)) throw new ApiError("exists", "Ese correo ya tiene una cuenta. Inicia sesión.");
  // The password is never stored: a real account keeps only a hash, in the backend.
  createCompany(input.email, input.company);
}

async function remoteRegister(input: { company: string; email: string; password: string }, signal?: AbortSignal): Promise<void> {
  const res = await fetch("/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  const body = (await res.json().catch(() => null)) as ApiSuccess<unknown> | ApiFailure | null;
  if (!res.ok || !body || "error" in body) {
    const err = body && "error" in body ? body.error : null;
    const message =
      res.status === 409
        ? "Ese correo ya tiene una cuenta. Inicia sesión."
        : res.status === 422
          ? "Revisa los datos: la contraseña necesita entre 8 y 128 caracteres y el correo debe ser válido."
          : "No pudimos enviar tu solicitud. Inténtalo de nuevo.";
    throw new ApiError(err?.code ?? `http_${res.status}`, message);
  }
}
