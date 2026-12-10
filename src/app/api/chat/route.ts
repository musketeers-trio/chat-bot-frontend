/**
 * Chat proxy (BFF) to the chatbot backend.
 *
 * The browser never sees the backend API key: it talks to this route, which holds
 * BACKEND_API_KEY on the server, creates the backend conversation, posts the message,
 * reads the run's event stream and answers with the whole reply (the UI animates it).
 *
 * With NEXT_PUBLIC_BACKEND_AUTH=1 the caller must be signed in, and the conversation is saved
 * under that person (`X-User-Id` comes from the encrypted session, never from the request).
 *
 * Backend contract: chat-bot repo, docs/frontend-integration.md.
 */
import { auth } from "@/auth";
import { BackendError, backendAuthEnabled, backendBase, backendCall, backendHeaders } from "@/lib/backend";

const REPLY_TIMEOUT_MS = 120_000;

type Fail = { error: { code: string; message: string }; meta: { request_id: string | null } };

const fail = (status: number, code: string, message: string, requestId: string | null = null) =>
  Response.json({ error: { code, message }, meta: { request_id: requestId } } satisfies Fail, { status });

/** Reads the run's SSE stream and returns the full assistant text. */
async function readReply(
  base: string,
  userId: string | undefined,
  runId: string,
  signal: AbortSignal,
): Promise<{ text: string; error: { code: string; message: string } | null }> {
  const res = await fetch(`${base}/api/v1/runs/${runId}/events`, {
    headers: backendHeaders(userId),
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
  const base = backendBase();
  if (!process.env.BACKEND_API_KEY) return fail(501, "chat_backend_disabled", "BACKEND_API_KEY is not configured.");

  let userId: string | undefined;
  if (backendAuthEnabled) {
    userId = (await auth())?.user?.id || undefined;
    if (!userId) return fail(401, "unauthenticated", "Inicia sesión para continuar.");
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) return fail(422, "invalid_message", "message is required.");
  let conversationId = typeof body?.backend_conversation_id === "string" ? body.backend_conversation_id : "";

  const timeout = AbortSignal.timeout(REPLY_TIMEOUT_MS);
  const signal = AbortSignal.any([request.signal, timeout]);
  let runId = "";
  try {
    const createConversation = async () =>
      (await backendCall<{ id: string }>("/conversations", { method: "POST", ...(userId ? { userId } : {}) })).id;
    const post = async () =>
      (
        await backendCall<{ run: { id: string } }>(`/conversations/${conversationId}/messages`, {
          body: { text: message },
          ...(userId ? { userId } : {}),
        })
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

    const { text, error } = await readReply(base, userId, runId, signal);
    if (error) return fail(502, error.code, error.message);
    if (!text) return fail(502, "empty_reply", "The assistant sent no answer.");
    return Response.json({
      data: { reply: text, suggestions: [], backend_conversation_id: conversationId },
      meta: { request_id: null },
    });
  } catch (err) {
    // The user pressed stop, or we ran out of time: an explicit cancel, never just a disconnect.
    if (runId) {
      void backendCall(`/runs/${runId}/cancel`, { method: "POST", ...(userId ? { userId } : {}) }).catch(() => undefined);
    }
    if (request.signal.aborted) return fail(499, "aborted", "Request aborted.");
    if (timeout.aborted) return fail(504, "reply_timeout", "The assistant took too long to answer.");
    if (err instanceof BackendError) return fail(502, err.code, err.message, err.requestId);
    return fail(502, "backend_unreachable", "No pude conectar con el asistente.");
  }
}
