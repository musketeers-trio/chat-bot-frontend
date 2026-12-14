/** Forwards the person's decision on a sensitive tool call to the backend (`POST /runs/:id/approvals`). */
import { auth } from "@/auth";
import { BackendError, backendCall } from "@/lib/backend";

const SAFE_ID = /^[A-Za-z0-9._-]{1,64}$/;

const fail = (status: number, code: string, message: string, details?: unknown) =>
  Response.json({ error: { code, message, details }, meta: { request_id: null } }, { status });

export async function POST(request: Request, ctx: { params: Promise<{ runId: string }> }) {
  const userId = (await auth())?.user?.id;
  if (!userId) return fail(401, "unauthenticated", "Inicia sesión para continuar.");
  const { runId } = await ctx.params;
  if (!SAFE_ID.test(runId)) return fail(404, "RESOURCE_NOT_FOUND", "Run not found.");

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const callId = typeof body?.call_id === "string" ? body.call_id : "";
  const inputHash = typeof body?.input_hash === "string" ? body.input_hash : "";
  const decision = body?.decision;
  if (!callId || !inputHash || (decision !== "approve" && decision !== "reject")) {
    return fail(422, "VALIDATION_FAILED", "call_id, decision and input_hash are required.");
  }
  try {
    // Only the three fields the backend defines are sent, so nothing else from the browser passes.
    const data = await backendCall<unknown>(`/runs/${runId}/approvals`, {
      method: "POST",
      userId,
      body: { call_id: callId, decision, input_hash: inputHash },
    });
    return Response.json({ data, meta: { request_id: null } });
  } catch (err) {
    if (err instanceof BackendError && err.status > 0) return fail(err.status, err.code, err.message, err.details);
    return fail(502, "backend_unreachable", "No pude conectar con el servidor.");
  }
}
