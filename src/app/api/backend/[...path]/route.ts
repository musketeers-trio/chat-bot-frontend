import { auth } from "@/auth";
import { BackendError, backendCall } from "@/lib/backend";

/**
 * Console actions (approve, reject, create a key, save rules...), the person's settings and
 * their conversations, forwarded to the backend.
 * The browser cannot call the backend itself (it would need the API key), so this route does it
 * with the signed-in person's id taken from the encrypted session, never from the request.
 * Only the console's own paths pass; the backend still decides who may do what (404 out of scope).
 */
const ALLOWED = new Set(["companies", "company", "keys", "skills", "mcp-servers", "models", "conversations", "me", "users", "support", "logs"]);
const SAFE_SEGMENT = /^[A-Za-z0-9._-]{1,64}$/;

/** Filters the log screens may send (everything else is dropped). Values are short and plain; the backend validates again. */
const QUERY: Record<string, RegExp> = {
  company_id: SAFE_SEGMENT,
  key_id: SAFE_SEGMENT,
  cursor: /^[A-Za-z0-9._~=-]{1,200}$/,
  status: /^(all|ok|error|[2-5]xx)$/,
  from: /^\d{4}-\d{2}-\d{2}T[\d:.]{5,12}Z$/,
  to: /^\d{4}-\d{2}-\d{2}T[\d:.]{5,12}Z$/,
  limit: /^\d{1,3}$/,
  q: /^[\p{L}\p{N} ._:@/-]{1,80}$/u,
};
function safeQuery(params: URLSearchParams): string {
  const out = new URLSearchParams();
  for (const [name, rule] of Object.entries(QUERY)) {
    const v = params.get(name);
    if (v && rule.test(v)) out.set(name, v);
  }
  const text = out.toString();
  return text ? `?${text}` : "";
}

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
  const query = safeQuery(new URL(request.url).searchParams);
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
