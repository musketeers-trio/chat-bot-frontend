import { BackendError, backendAuthEnabled, backendCall } from "@/lib/backend";

/**
 * Sign-up ("Solicitar acceso") for the real backend. The browser cannot call the backend
 * itself (it would need the API key), so this route does it from the server. It creates the
 * company (pending review) and its admin; the page then signs the person in through Auth.js.
 */
export async function POST(request: Request) {
  if (!backendAuthEnabled) {
    return Response.json({ error: { code: "disabled", message: "Registration runs against the backend only." } }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  try {
    await backendCall("/auth/register", {
      body: { company: text(body?.company), email: text(body?.email), password: text(body?.password) },
    });
    return Response.json({ data: { ok: true } }, { status: 201 });
  } catch (err) {
    if (err instanceof BackendError && err.status > 0) {
      return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
    }
    return Response.json({ error: { code: "backend_unreachable", message: "No pude conectar con el servidor." } }, { status: 502 });
  }
}
