/**
 * Passes a run's event stream (SSE) from the backend to the browser, keeping the backend key on
 * the server. `Last-Event-ID` is forwarded so a dropped connection resumes without repeats.
 *
 * The browser closing this stream only closes the upstream read: it never cancels the run
 * (backend rule). Cancel is its own route.
 */
import { auth } from "@/auth";
import { BackendError, backendBase, backendHeaders } from "@/lib/backend";

const SAFE_ID = /^[A-Za-z0-9._-]{1,64}$/;

const fail = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message }, meta: { request_id: null } }, { status });

export async function GET(request: Request, ctx: { params: Promise<{ runId: string }> }) {
  if (!process.env.BACKEND_API_KEY) return fail(501, "chat_backend_disabled", "BACKEND_API_KEY is not configured.");
  const userId = (await auth())?.user?.id;
  if (!userId) return fail(401, "unauthenticated", "Inicia sesión para continuar.");
  const { runId } = await ctx.params;
  if (!SAFE_ID.test(runId)) return fail(404, "RESOURCE_NOT_FOUND", "Run not found.");

  const lastId = request.headers.get("last-event-id");
  const headers = backendHeaders(userId, { Accept: "text/event-stream" });
  if (lastId && /^\d{1,12}$/.test(lastId)) headers.set("Last-Event-ID", lastId);

  let upstream: Response;
  try {
    upstream = await fetch(`${backendBase()}/api/v1/runs/${runId}/events`, { headers, cache: "no-store", signal: request.signal });
  } catch (err) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    if (err instanceof BackendError) return fail(502, err.code, err.message);
    return fail(502, "backend_unreachable", "No pude conectar con el asistente.");
  }
  if (upstream.status === 204) return new Response(null, { status: 204 });
  if (!upstream.ok || !upstream.body) {
    const body = (await upstream.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    return fail(upstream.status === 404 ? 404 : 502, body?.error?.code ?? `http_${upstream.status}`, body?.error?.message ?? "No pude seguir la respuesta.");
  }
  return new Response(upstream.body, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}
