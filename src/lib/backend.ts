/**
 * Server-side client for the chatbot backend (chat-bot repo, docs/frontend-integration.md).
 *
 * Only route handlers, server actions and `authorize` import this. It holds BACKEND_API_KEY,
 * which must never reach the browser, and names the signed-in person with `X-User-Id`
 * (taken from the encrypted session cookie, never from the request body).
 */

export type Pagination = { page: number; per_page: number; total: number; total_pages: number; has_more: boolean };
export type Envelope<T> = { data: T; meta: { request_id: string | null; pagination?: Pagination } };

export class BackendError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId: string | null = null,
    readonly details: unknown = undefined,
  ) {
    super(message);
  }
}

export const backendBase = () => (process.env.BACKEND_URL || "http://localhost:3000").replace(/\/$/, "");

export function backendKey(): string {
  const key = process.env.BACKEND_API_KEY;
  if (!key) throw new BackendError(501, "backend_disabled", "BACKEND_API_KEY is not configured.");
  return key;
}

/** Headers every backend call carries. `userId` is the signed-in person, when there is one. */
export function backendHeaders(userId?: string, extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("Authorization", `Bearer ${backendKey()}`);
  if (userId) headers.set("X-User-Id", userId);
  return headers;
}

type CallOptions = { method?: string; body?: unknown; userId?: string; signal?: AbortSignal };

/** Like `backendCall`, but keeps `meta` (a list's pagination). */
export async function backendEnvelope<T>(path: string, options: CallOptions = {}): Promise<Envelope<T>> {
  let res: Response;
  try {
    res = await fetch(`${backendBase()}/api/v1${path}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: backendHeaders(options.userId, {
        Accept: "application/json",
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      }),
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      cache: "no-store",
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (err) {
    if (err instanceof BackendError) throw err;
    if (options.signal?.aborted) throw err;
    throw new BackendError(0, "backend_unreachable", "No pude conectar con el servidor.");
  }
  const body = (await res.json().catch(() => null)) as
    | Envelope<T>
    | { error: { code: string; message: string; details?: unknown }; meta?: { request_id?: string | null } }
    | null;
  if (!res.ok || !body || "error" in body) {
    const err = body && "error" in body ? body.error : null;
    throw new BackendError(
      res.status,
      err?.code ?? `http_${res.status}`,
      err?.message ?? "El servidor falló.",
      body && "meta" in body ? (body.meta?.request_id ?? null) : null,
      err?.details,
    );
  }
  return body;
}

export async function backendCall<T>(path: string, options: CallOptions = {}): Promise<T> {
  return (await backendEnvelope<T>(path, options)).data;
}

/**
 * Opens a conversation under the signed-in person and says who is talking (`end_user.id`, their
 * account id, never their email), so the activity log can be read per person. A backend from before
 * that field answers 422 to an `end_user` without a token: the thread is then opened the old way,
 * so the chat never depends on the backend being up to date. Any other failure is not retried.
 */
export async function openConversation(userId: string): Promise<string> {
  try {
    return (await backendCall<{ id: string }>("/conversations", { method: "POST", userId, body: { end_user: { id: userId } } })).id;
  } catch (err) {
    if (!(err instanceof BackendError) || err.status !== 422) throw err;
    return (await backendCall<{ id: string }>("/conversations", { method: "POST", userId })).id;
  }
}
