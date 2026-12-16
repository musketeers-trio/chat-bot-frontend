"use client";

/**
 * Accounts of the platform: the list for the Maker team, creating team accounts, resetting or
 * turning accounts off, and each person changing their own password. Everything goes through
 * /api/backend/*; passwords are only ever sent, never kept.
 */

export type UserRow = {
  id: string;
  email: string;
  role: "super" | "company";
  companyName: string | null;
  disabled: boolean;
  createdAt: number;
};

export type Outcome<T = undefined> = { ok: true; data: T } | { ok: false; message: string };

type Wire = { id: string; email: string; role: "super" | "company"; company_name: string | null; disabled: boolean; created_at: string };
const toRow = (u: Wire): UserRow => ({
  id: u.id,
  email: u.email,
  role: u.role,
  companyName: u.company_name,
  disabled: u.disabled,
  createdAt: Date.parse(u.created_at),
});

/** The message the person sees for a refusal, in Spanish, never the raw server text. */
function explain(status: number, error?: { message?: string; details?: { fields?: string[] } }): string {
  const field = error?.details?.fields?.[0];
  if (status === 401) return "Tu sesión expiró. Inicia sesión de nuevo.";
  if (status === 404) return "No encontramos esa cuenta.";
  if (status === 409) return "Ese correo ya tiene una cuenta.";
  if (status === 429) return "Demasiados intentos. Espera unos minutos.";
  if (status === 422) {
    if (field === "email") return "El correo no es válido.";
    if (field === "password" || field === "new_password") return "La contraseña necesita entre 8 y 128 caracteres.";
    if (field === "current_password") return "La contraseña actual no es correcta.";
    if (field === "user" && error?.message) return error.message; // already written for the person
  }
  return "No pudimos completar la acción. Inténtalo de nuevo.";
}

async function call<T>(method: string, path: string, body?: unknown): Promise<Outcome<T>> {
  try {
    const res = await fetch(`/api/backend/${path}`, {
      method,
      headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as { data?: T; error?: { message?: string; details?: { fields?: string[] } } } | null;
    if (!res.ok || !json || json.error) return { ok: false, message: explain(res.status, json?.error) };
    return { ok: true, data: json.data as T };
  } catch {
    return { ok: false, message: "No pudimos conectar con el servidor. Inténtalo de nuevo." };
  }
}

/** No backend configured: accounts live only in the backend, so there is nothing to manage here. */
const DEMO = !process.env.NEXT_PUBLIC_API_URL;
const NEEDS_SERVER: Outcome<never> = { ok: false, message: "Las cuentas se gestionan en el servidor. Conéctalo para usar esta opción." };

export async function listUsers(): Promise<Outcome<UserRow[]>> {
  if (DEMO) return NEEDS_SERVER;
  const r = await call<Wire[]>("GET", "users");
  return r.ok ? { ok: true, data: r.data.map(toRow) } : r;
}

export const createTeamUser = (email: string, password: string): Promise<Outcome> => (DEMO ? Promise.resolve(NEEDS_SERVER) : call("POST", "users", { email: email.trim(), password }));

export const resetUserPassword = (id: string, password: string): Promise<Outcome> => (DEMO ? Promise.resolve(NEEDS_SERVER) : call("POST", `users/${id}/password`, { password }));

export const setUserDisabled = (id: string, disabled: boolean): Promise<Outcome> => (DEMO ? Promise.resolve(NEEDS_SERVER) : call("POST", `users/${id}/${disabled ? "disable" : "enable"}`, {}));

/** Without a backend the demo accepts the change (nothing is stored); the dialog says so. */
export const changeMyPassword = (current: string, next: string): Promise<Outcome> =>
  DEMO ? Promise.resolve({ ok: true, data: undefined }) : call("POST", "me/password", { current_password: current, new_password: next });
