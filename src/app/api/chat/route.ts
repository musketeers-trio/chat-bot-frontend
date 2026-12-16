/**
 * Chat proxy (BFF) to the chatbot backend: starts a turn.
 *
 * The browser never sees the backend API key: it talks to this route, which holds
 * BACKEND_API_KEY on the server, creates the backend conversation if needed and posts the
 * message. It answers at once with the run id (the backend answers `202`; the model is not called
 * inside the request). The browser then follows the run on `/api/chat/runs/:id/events`, decides
 * approvals on `.../approvals` and stops it on `.../cancel`.
 *
 * Nothing here cancels a run when a connection closes: only the cancel route does.
 *
 * The caller must be signed in, and the conversation is saved under that person (`X-User-Id`
 * comes from the encrypted session, never from the request).
 *
 * Backend contract: chat-bot repo, docs/frontend-integration.md.
 */
import { auth } from "@/auth";
import { BackendError, backendCall, openConversation } from "@/lib/backend";

type Fail = { error: { code: string; message: string }; meta: { request_id: string | null } };

const fail = (status: number, code: string, message: string, requestId: string | null = null) =>
  Response.json({ error: { code, message }, meta: { request_id: requestId } } satisfies Fail, { status });

export async function POST(request: Request) {
  if (!process.env.BACKEND_API_KEY) return fail(501, "chat_backend_disabled", "BACKEND_API_KEY is not configured.");

  const userId = (await auth())?.user?.id;
  if (!userId) return fail(401, "unauthenticated", "Inicia sesión para continuar.");

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) return fail(422, "invalid_message", "message is required.");
  let conversationId = typeof body?.backend_conversation_id === "string" ? body.backend_conversation_id : "";

  try {
    if (!conversationId) conversationId = await openConversation(userId);
    // A 404 here means the thread is gone or not this person's: it is not silently replaced.
    const created = await backendCall<{ run: { id: string; status: string } }>(`/conversations/${conversationId}/messages`, {
      body: { text: message },
      userId,
    });
    return Response.json(
      { data: { run_id: created.run.id, backend_conversation_id: conversationId }, meta: { request_id: null } },
      { status: 202 },
    );
  } catch (err) {
    if (err instanceof BackendError && err.status > 0) return fail(err.status === 404 ? 404 : 502, err.code, err.message, err.requestId);
    return fail(502, "backend_unreachable", "No pude conectar con el asistente.");
  }
}
