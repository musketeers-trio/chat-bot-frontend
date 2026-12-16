"use client";

/**
 * The company's MCP servers: instead of registering each skill by hand, the company gives Musk
 * one address and Musk reads the tools from it. Each tool becomes a skill named
 * `server__tool`, created switched off. Everything goes through /api/backend/mcp-servers.
 * The access token is sent once and never comes back; the backend only says whether there is one.
 */

import type { Outcome } from "./skills";

export type McpServer = {
  id: string;
  slug: string;
  url: string;
  hasToken: boolean;
  /** The Musk API key sent as its token, or null when it has a token of its own (or none). */
  apiKeyId: string | null;
  /** Its key is revoked or switched off for MCP: Musk does not call its tools. */
  paused: boolean;
  protocolVersion: string | null;
  syncedAt: number | null;
};

/** What changed after reading the tools again. */
export type McpReport = {
  added: string[];
  changed: string[];
  removed: string[];
  unchanged: string[];
  skipped: { tool: string; reason: string }[];
};

type WireServer = {
  id: string;
  slug: string;
  url: string;
  has_token: boolean;
  api_key_id?: string | null;
  paused?: boolean;
  protocol_version: string | null;
  synced_at: string | null;
};
type WireResult = { server: WireServer; sync: McpReport };

const toServer = (w: WireServer): McpServer => ({
  id: w.id,
  slug: w.slug,
  url: w.url,
  hasToken: w.has_token,
  apiKeyId: w.api_key_id ?? null,
  paused: w.paused ?? false,
  protocolVersion: w.protocol_version,
  syncedAt: w.synced_at ? Date.parse(w.synced_at) : null,
});
const toResult = (w: WireResult) => ({ server: toServer(w.server), report: w.sync });

/** Same rule as the backend: lowercase, numbers and _, starting with a letter, at most 30. */
export const MCP_SLUG = /^[a-z][a-z0-9_]{1,29}$/;

type WireError = { message?: string; details?: { fields?: string[] } };

function explain(status: number, error?: WireError): string {
  const field = error?.details?.fields?.[0];
  if (status === 401) return "Tu sesión expiró. Inicia sesión de nuevo.";
  if (status === 404) return "No encontramos ese servidor.";
  if (status === 409) return "Ya tienes un servidor con ese nombre.";
  if (status === 422) {
    // The backend explains why it could not read the server; show it as it comes.
    if (error?.message?.startsWith("The MCP server could not be read")) return `No pudimos leer el servidor: ${error.message.split(": ").slice(1).join(": ")}`;
    if (error?.message?.includes("at most")) return "Llegaste al máximo de servidores MCP o de skills de tu empresa.";
    if (field === "company") return "Tu empresa no está activa.";
    if (field === "slug") return "El nombre necesita 2 a 30 caracteres: minúsculas, números y _, empezando por una letra.";
    if (field === "url") return "La dirección no es válida. Debe ser https y apuntar a un servidor público.";
    if (field === "token") return error?.message?.includes("not both") ? "Usa un token propio o una API key de Musk, no los dos." : "El token no es válido: sin espacios y máximo 4096 caracteres.";
    if (field === "api_key_id") {
      if (error?.message?.includes("Switch MCP on")) return "Enciende MCP en esa API key primero (Integraciones → API keys).";
      if (error?.message?.includes("Paste")) return "Pega esa API key una vez en Integraciones → API keys para poder usarla en MCP.";
      if (error?.message?.includes("revoked or switched off")) return "La API key de este servidor está revocada o tiene MCP apagado. Enciéndela o elige otra.";
      if (error?.message?.includes("revoked")) return "Esa API key está revocada.";
      return "Esa API key no existe.";
    }
    if (error?.message) return error.message;
  }
  if (status === 500) return "Los servidores MCP no están disponibles en este servidor todavía.";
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

export async function listMcpServers(): Promise<Outcome<McpServer[]>> {
  const r = await call<WireServer[]>("GET", "mcp-servers");
  return r.ok ? { ok: true, data: r.data.map(toServer) } : r;
}

/** Musk reads the tools before saving: a server it cannot read is not stored. */
/** `apiKeyId`: send that Musk API key as the token instead of a token of its own. */
export async function connectMcpServer(input: { slug: string; url: string; token: string; apiKeyId?: string }): Promise<Outcome<{ server: McpServer; report: McpReport }>> {
  const token = input.token.trim();
  const r = await call<WireResult>("POST", "mcp-servers", {
    slug: input.slug.trim(),
    url: input.url.trim(),
    ...(input.apiKeyId ? { api_key_id: input.apiKeyId } : token ? { token } : {}),
  });
  return r.ok ? { ok: true, data: toResult(r.data) } : r;
}

export async function syncMcpServer(id: string): Promise<Outcome<{ server: McpServer; report: McpReport }>> {
  const r = await call<WireResult>("POST", `mcp-servers/${id}/sync`, {});
  return r.ok ? { ok: true, data: toResult(r.data) } : r;
}

/** `token: null` removes it; a token replaces the key; `apiKeyId` uses that key. Fields left out stay. */
export async function updateMcpServer(id: string, patch: { url?: string; token?: string | null; apiKeyId?: string | null }): Promise<Outcome<{ server: McpServer; report: McpReport }>> {
  const { apiKeyId, ...rest } = patch;
  const r = await call<WireResult>("PATCH", `mcp-servers/${id}`, { ...rest, ...(apiKeyId === undefined ? {} : { api_key_id: apiKeyId }) });
  return r.ok ? { ok: true, data: toResult(r.data) } : r;
}

/** Also deletes every skill that came from this server. */
export const deleteMcpServer = (id: string) => call("DELETE", `mcp-servers/${id}`);

/** One line for the report, in plain words. */
export function describeReport(r: McpReport): string {
  const parts = [
    r.added.length ? `${r.added.length} ${r.added.length === 1 ? "nueva" : "nuevas"} (apagadas hasta que las actives)` : "",
    r.changed.length ? `${r.changed.length} ${r.changed.length === 1 ? "cambió" : "cambiaron"} y se apagaron para que las revises` : "",
    r.removed.length ? `${r.removed.length} ya no ${r.removed.length === 1 ? "existe" : "existen"} y se quitaron` : "",
    r.unchanged.length ? `${r.unchanged.length} sin cambios` : "",
    r.skipped.length ? `${r.skipped.length} no se pudieron usar` : "",
  ].filter(Boolean);
  return parts.length ? `Herramientas: ${parts.join(", ")}.` : "El servidor no ofrece herramientas.";
}

/**
 * How the company gives Musk its tools: `api` (skills registered by hand) or `mcp` (read from its
 * MCP servers). One or the other; the backend refuses to switch while tools of the other way exist.
 */
export type SkillSource = "api" | "mcp";

function explainSource(message: string): string {
  if (message.includes("Delete your API skills")) return "Borra primero tus skills de API para pasarte a MCP.";
  if (message.includes("Remove your MCP servers")) return "Quita primero tus servidores MCP para pasarte a API.";
  return message;
}

export async function getSkillSource(): Promise<Outcome<SkillSource>> {
  const r = await call<{ skill_source?: SkillSource }>("GET", "company");
  return r.ok ? { ok: true, data: r.data.skill_source ?? "api" } : r;
}

export async function setSkillSource(source: SkillSource): Promise<Outcome<SkillSource>> {
  const r = await call<{ skill_source?: SkillSource }>("PUT", "company/skill-source", { skill_source: source });
  return r.ok ? { ok: true, data: r.data.skill_source ?? "api" } : { ok: false, message: explainSource(r.message) };
}
