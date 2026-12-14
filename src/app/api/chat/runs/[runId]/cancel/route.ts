/** Stops a run (`POST /runs/:id/cancel`). The only way to cancel: a closed connection never does. */
import { auth } from "@/auth";
import { BackendError, backendCall } from "@/lib/backend";

const SAFE_ID = /^[A-Za-z0-9._-]{1,64}$/;

const fail = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message }, meta: { request_id: null } }, { status });

export async function POST(_request: Request, ctx: { params: Promise<{ runId: string }> }) {
  const userId = (await auth())?.user?.id;
  if (!userId) return fail(401, "unauthenticated", "Inicia sesión para continuar.");
  const { runId } = await ctx.params;
  if (!SAFE_ID.test(runId)) return fail(404, "RESOURCE_NOT_FOUND", "Run not found.");
  try {
    const data = await backendCall<unknown>(`/runs/${runId}/cancel`, { method: "POST", userId, body: {} });
    return Response.json({ data, meta: { request_id: null } });
  } catch (err) {
    if (err instanceof BackendError && err.status > 0) return fail(err.status, err.code, err.message);
    return fail(502, "backend_unreachable", "No pude conectar con el servidor.");
  }
}
