/**
 * Server-side client for the chatbot backend (chat-bot repo, docs/frontend-integration.md).
 *
 * Only route handlers, server actions and `authorize` import this. It holds BACKEND_API_KEY,
 * which must never reach the browser, and names the signed-in person with `X-User-Id`
 * (taken from the encrypted session cookie, never from the request body).
 */

/** Build-time flag shared with the browser: sign-in and registration go through the backend. */
export const backendAuthEnabled = process.env.NEXT_PUBLIC_BACKEND_AUTH === "1";

type Envelope<T> = { data: T; meta: { request_id: string | null } };

export class BackendError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId: string | null = null,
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

export async function backendCall<T>(
  path: string,
  options: { method?: string; body?: unknown; userId?: string; signal?: AbortSignal } = {},
): Promise<T> {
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
    | { error: { code: string; message: string }; meta?: { request_id?: string | null } }
    | null;
  if (!res.ok || !body || "error" in body) {
    const err = body && "error" in body ? body.error : null;
    throw new BackendError(
      res.status,
      err?.code ?? `http_${res.status}`,
      err?.message ?? "El servidor falló.",
      body && "meta" in body ? (body.meta?.request_id ?? null) : null,
    );
  }
  return body.data;
}
