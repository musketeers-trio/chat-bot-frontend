import { auth } from "@/auth";
import { BackendError, backendEnvelope } from "@/lib/backend";

/**
 * "Seguimiento": what happens to each person talking to an assistant (what they write, failed
 * answers, skills that did not respond, dropped connections), forwarded to the backend.
 * The backend decides who sees what: the platform team every company, a company only itself.
 * This route only names which query parameters may pass, and keeps the list's pagination, which
 * the generic console proxy drops. The person comes from the encrypted session, never from the request.
 */
const PARAMS = ["company_id", "end_user_id", "conversation_id", "kind", "severity", "page", "per_page"] as const;
const MAX_VALUE = 200;

export async function GET(request: Request) {
  const userId = (await auth())?.user?.id;
  if (!userId) {
    return Response.json({ error: { code: "unauthenticated", message: "Inicia sesión para continuar." } }, { status: 401 });
  }

  const from = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const name of PARAMS) {
    const value = from.get(name);
    if (value !== null && value.length <= MAX_VALUE) query.set(name, value);
  }
  const text = query.toString();

  try {
    const { data, meta } = await backendEnvelope<unknown>(`/activity${text ? `?${text}` : ""}`, { userId });
    return Response.json({ data, meta: { pagination: meta.pagination } }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof BackendError && err.status > 0) {
      return Response.json({ error: { code: err.code, message: err.message, details: err.details } }, { status: err.status });
    }
    return Response.json({ error: { code: "backend_unreachable", message: "No pude conectar con el servidor." } }, { status: 502 });
  }
}
