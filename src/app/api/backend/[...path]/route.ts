import { auth } from "@/auth";
import { BackendError, backendCall } from "@/lib/backend";

/**
 * Console actions (approve, reject, create a key, save rules...), the person's settings and
 * their conversations, forwarded to the backend.
 * The browser cannot call the backend itself (it would need the API key), so this route does it
 * with the signed-in person's id taken from the encrypted session, never from the request.
 * Only the console's own paths pass; the backend still decides who may do what (404 out of scope).
 */
const ALLOWED = new Set(["companies", "company", "keys", "skills", "models", "conversations", "me", "users"]);
const SAFE_SEGMENT = /^[A-Za-z0-9._-]{1,64}$/;

type Ctx = { params: Promise<{ path: string[] }> };

async function forward(request: Request, ctx: Ctx) {
  const userId = (await auth())?.user?.id;
  if (!userId) return Response.json({ error: { code: "unauthenticated", message: "Inicia sesión para continuar." } }, { status: 401 });

  const { path } = await ctx.params;
  // Under "me" only settings and the password change pass (the rest of /me is read by the state route).
  const meOk = path[0] !== "me" || (path.length === 2 && (path[1] === "settings" || path[1] === "password"));
  if (!path.length || !ALLOWED.has(path[0]) || !meOk || !path.every((s) => SAFE_SEGMENT.test(s))) {
    return Response.json({ error: { code: "not_found", message: "Route not found." } }, { status: 404 });
  }
  const search = new URL(request.url).searchParams.get("company_id");
  const query = search && SAFE_SEGMENT.test(search) ? `?company_id=${encodeURIComponent(search)}` : "";
  const hasBody = request.method !== "GET" && request.method !== "DELETE";
  const body = hasBody ? await request.json().catch(() => ({})) : undefined;

  try {
    const data = await backendCall<unknown>(`/${path.join("/")}${query}`, {
      method: request.method,
      userId,
      ...(hasBody ? { body } : {}),
    });
    return Response.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof BackendError && err.status > 0) {
      return Response.json({ error: { code: err.code, message: err.message, details: err.details } }, { status: err.status });
    }
    return Response.json({ error: { code: "backend_unreachable", message: "No pude conectar con el servidor." } }, { status: 502 });
  }
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
