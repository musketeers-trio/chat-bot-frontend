/**
 * Chat proxy (BFF) to the chatbot backend.
 *
 * The browser never sees the backend API key: it talks to this route, which holds
 * BACKEND_API_KEY on the server, creates the backend conversation, posts the message,
 * reads the run's event stream and answers with the whole reply (the UI animates it).
 *
 * Backend contract: chat-bot repo, docs/frontend-integration.md.
 */

const REPLY_TIMEOUT_MS = 120_000;

type Fail = { error: { code: string; message: string }; meta: { request_id: string | null } };

const fail = (status: number, code: string, message: string, requestId: string | null = null) =>
  Response.json({ error: { code, message }, meta: { request_id: requestId } } satisfies Fail, { status });

type Envelope<T> = { data: T; meta: { request_id: string } };

class BackendError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId: string | null,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit, base: string, key: string): Promise<T> {
  const res = await fetch(`${base}/api/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as
    | Envelope<T>
    | { error: { code: string; message: string }; meta?: { request_id?: string } }
    | null;
  if (!res.ok || !body || "error" in body) {
    const err = body && "error" in body ? body.error : null;
    throw new BackendError(
      res.status,
      err?.code ?? `http_${res.status}`,
      err?.message ?? "The assistant backend failed.",
      body && "meta" in body ? (body.meta?.request_id ?? null) : null,
    );
  }
  return body.data;
}

/** Reads the run's SSE stream and returns the full assistant text. */
async function readReply(
  base: string,
  key: string,
  runId: string,
  signal: AbortSignal,
): Promise<{ text: string; error: { code: string; message: string } | null }> {
  const res = await fetch(`${base}/api/v1/runs/${runId}/events`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
    signal,
  });
  if (!res.ok || !res.body) throw new BackendError(res.status, `http_${res.status}`, "Could not follow the answer.", null);

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let text = "";
  let error: { code: string; message: string } | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const lines = block.split("\n");
      const field = (name: string) => lines.find((l) => l.startsWith(`${name}:`))?.slice(name.length + 1).trim();
      const event = field("event");
      if (!event) continue;
      const data = JSON.parse(field("data") ?? "{}") as Record<string, unknown>;
      if (event === "message.delta") text += String(data.text ?? "");
      if (event === "error") error = data.error as { code: string; message: string };
      if (event === "done") return { text, error };
    }
  }
  return { text, error };
}

export async function POST(request: Request) {
  const base = (process.env.BACKEND_URL || "http://localhost:3000").replace(/\/$/, "");
  const key = process.env.BACKEND_API_KEY;
  if (!key) return fail(501, "chat_backend_disabled", "BACKEND_API_KEY is not configured.");

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) return fail(422, "invalid_message", "message is required.");
  let conversationId = typeof body?.backend_conversation_id === "string" ? body.backend_conversation_id : "";

  const timeout = AbortSignal.timeout(REPLY_TIMEOUT_MS);
  const signal = AbortSignal.any([request.signal, timeout]);
  let runId = "";
  try {
    const createConversation = async () =>
      (await call<{ id: string }>("/conversations", { method: "POST" }, base, key)).id;
    const post = async () =>
      (
        await call<{ run: { id: string } }>(
          `/conversations/${conversationId}/messages`,
          { method: "POST", body: JSON.stringify({ text: message }) },
          base,
          key,
        )
      ).run.id;

    if (!conversationId) conversationId = await createConversation();
    try {
      runId = await post();
    } catch (err) {
      // The saved id is stale (backend data was reset): start a fresh conversation once.
      if (err instanceof BackendError && err.status === 404) {
        conversationId = await createConversation();
        runId = await post();
      } else throw err;
    }

    const { text, error } = await readReply(base, key, runId, signal);
    if (error) return fail(502, error.code, error.message);
    if (!text) return fail(502, "empty_reply", "The assistant sent no answer.");
    return Response.json({
      data: { reply: text, suggestions: [], backend_conversation_id: conversationId },
      meta: { request_id: null },
    });
  } catch (err) {
    // The user pressed stop, or we ran out of time: an explicit cancel, never just a disconnect.
    if (runId) {
      void call(`/runs/${runId}/cancel`, { method: "POST" }, base, key).catch(() => undefined);
    }
    if (request.signal.aborted) return fail(499, "aborted", "Request aborted.");
    if (timeout.aborted) return fail(504, "reply_timeout", "The assistant took too long to answer.");
    if (err instanceof BackendError) return fail(502, err.code, err.message, err.requestId);
    return fail(502, "backend_unreachable", "No pude conectar con el asistente.");
  }
}
