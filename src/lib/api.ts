/**
 * Chat API client.
 *
 * Follows the backend's API standard (chat-bot repo, docs/adr/0009):
 * routes under /api/v1, success `{ data, meta }`, error `{ error, meta }`.
 *
 * Chat goes through this app's server (/api/chat), which holds the backend key and saves the
 * conversation in the database under the signed-in person.
 */

export type Meta = { request_id: string | null; [key: string]: unknown };
export type ApiSuccess<T> = { data: T; meta: Meta };
export type ApiFailure = { error: { code: string; message: string }; meta: Meta };

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type ChatReply = {
  reply: string;
  /** Follow-up questions the UI shows as chips */
  suggestions: string[];
};

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const API_URL = process.env.NEXT_PUBLIC_API_URL;
async function sendViaBff(
  input: { conversationId: string; message: string },
  signal?: AbortSignal,
): Promise<ChatReply> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      message: input.message,
      backend_conversation_id: input.conversationId,
    }),
    signal,
  });
  const body = (await res.json().catch(() => null)) as
    | (ApiSuccess<ChatReply & { backend_conversation_id?: string }>)
    | ApiFailure
    | null;
  if (!res.ok || !body || "error" in body) {
    const err = body && "error" in body ? body.error : null;
    throw new ApiError(err?.code ?? `http_${res.status}`, err?.message ?? "No pude conectar con el asistente.");
  }
  return { reply: body.data.reply, suggestions: body.data.suggestions ?? [] };
}

export type Tone = "cercano" | "profesional" | "divertido" | "calmado";

export async function sendMessage(
  input: { conversationId: string; message: string; history: ChatTurn[]; tone: Tone; userName?: string },
  signal?: AbortSignal,
): Promise<ChatReply> {
  // Chat always goes through this app's server (/api/chat): it keeps the backend key and saves
  // the conversation under the signed-in person.
  return sendViaBff(input, signal);
}


export const apiBaseUrl = () => (API_URL ? `${API_URL}/api/v1` : "https://api.tu-dominio.com/api/v1");
export const apiIsLive = () => Boolean(API_URL);

// TODO(backend): confirm the health route.
const HEALTH_PATH = "/api/v1/health";

/** Pings the backend. Without NEXT_PUBLIC_API_URL it is simulated so the flow can be designed. */
export async function testConnection(signal?: AbortSignal): Promise<{ ok: boolean; simulated: boolean; ms: number }> {
  const t0 = performance.now();
  if (!API_URL) {
    await new Promise((r) => setTimeout(r, 900));
    return { ok: true, simulated: true, ms: Math.round(performance.now() - t0) };
  }
  try {
    const res = await fetch(`${API_URL}${HEALTH_PATH}`, { signal, headers: { Accept: "application/json" } });
    return { ok: res.ok, simulated: false, ms: Math.round(performance.now() - t0) };
  } catch {
    return { ok: false, simulated: false, ms: Math.round(performance.now() - t0) };
  }
}
