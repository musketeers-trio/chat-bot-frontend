"use client";

/**
 * The company's Musk API keys, from the backend (/api/backend/keys). One key serves both ways:
 * - API: the company's app calls Musk with it.
 * - MCP: Musk sends that same key as the token to the company's MCP servers.
 * The secret is shown once, when the key is created, and never comes back.
 */

import type { Outcome } from "./skills";

export type MuskKey = {
  id: string;
  label: string;
  prefix: string;
  last4: string;
  createdAt: number;
  createdBy: "super" | "company";
  revokedAt: number | null;
  apiEnabled: boolean;
  mcpEnabled: boolean;
  /** Musk keeps a sealed copy, so MCP can be switched on without pasting the key. */
  mcpReady: boolean;
};

type Wire = {
  id: string;
  label: string;
  prefix: string;
  last4: string;
  created_at: string;
  created_by: "super" | "company";
  revoked_at: string | null;
  api_enabled?: boolean;
  mcp_enabled?: boolean;
  mcp_ready?: boolean;
};

const toKey = (w: Wire): MuskKey => ({
  id: w.id,
  label: w.label,
  prefix: w.prefix,
  last4: w.last4,
  createdAt: Date.parse(w.created_at),
  createdBy: w.created_by,
  revokedAt: w.revoked_at ? Date.parse(w.revoked_at) : null,
  apiEnabled: w.api_enabled ?? true,
  mcpEnabled: w.mcp_enabled ?? false,
  mcpReady: w.mcp_ready ?? false,
});

/** True when this copy of the app talks to a real backend; otherwise keys stay in the prototype. */
export const keysFromBackend = () => !!process.env.NEXT_PUBLIC_API_URL;

type WireError = { message?: string; details?: { fields?: string[] } };

function explain(status: number, error?: WireError): string {
  const field = error?.details?.fields?.[0];
  if (status === 401) return "Tu sesión expiró. Inicia sesión de nuevo.";
  if (status === 404) return "No encontramos esa key.";
  if (status === 422) {
    if (field === "secret" && error?.message?.startsWith("That is not")) return "Esa no es esta key. Pégala completa, tal como la copiaste.";
    if (field === "secret") return "Pega esta key una vez para que Musk pueda enviarla a tus servidores MCP.";
    if (field === "key") return "La key está revocada.";
    if (field === "company") return "Tu empresa no está activa.";
    if (field === "label") return "El nombre es demasiado largo.";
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
    const json = (await res.json().catch(() => null)) as { data?: T; error?: WireError } | null;
    if (!res.ok || !json || json.error) return { ok: false, message: explain(res.status, json?.error) };
    return { ok: true, data: json.data as T };
  } catch {
    return { ok: false, message: "No pudimos conectar con el servidor. Inténtalo de nuevo." };
  }
}

export async function listKeys(): Promise<Outcome<MuskKey[]>> {
  const r = await call<Wire[]>("GET", "keys");
  return r.ok ? { ok: true, data: r.data.map(toKey) } : r;
}

export async function createKey(label: string): Promise<Outcome<{ key: MuskKey; secret: string }>> {
  const r = await call<{ key: Wire; secret: string }>("POST", "keys", { label: label.trim() });
  return r.ok ? { ok: true, data: { key: toKey(r.data.key), secret: r.data.secret } } : r;
}

export async function revokeKey(id: string): Promise<Outcome<MuskKey>> {
  const r = await call<Wire>("POST", `keys/${id}/revoke`, {});
  return r.ok ? { ok: true, data: toKey(r.data) } : r;
}

/** `secret`: the key pasted once, for a key Musk has no copy of yet. */
export async function updateKey(id: string, changes: { apiEnabled?: boolean; mcpEnabled?: boolean; secret?: string }): Promise<Outcome<MuskKey>> {
  const r = await call<Wire>("PATCH", `keys/${id}`, {
    ...(changes.apiEnabled === undefined ? {} : { api_enabled: changes.apiEnabled }),
    ...(changes.mcpEnabled === undefined ? {} : { mcp_enabled: changes.mcpEnabled }),
    ...(changes.secret === undefined ? {} : { secret: changes.secret.trim() }),
  });
  return r.ok ? { ok: true, data: toKey(r.data) } : r;
}
