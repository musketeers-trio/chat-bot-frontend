import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { backendBase } from "@/lib/backend";
import { frameAncestors, loadEmbedConfig } from "@/lib/embed-config";
import { isEmbedPath } from "@/lib/embed-look";

/**
 * First line of defense: anyone without a valid (encrypted) session cookie is sent to /login
 * before the page even loads. Role and company-status rules are still enforced by
 * <RequireSession> in the UI, and by the backend on every API call (the real boundary).
 */
const authProxy = auth((req) => {
  if (!req.auth) {
    const url = new URL("/login", req.nextUrl);
    return NextResponse.redirect(url);
  }
});

/**
 * /embed (and every page under it, like the launcher) is the chat inside a host's iframe: public (the person's token arrives later through
 * postMessage), but only the origins the company registered may frame it. The list is read here
 * with the platform's shared key; an unknown company or no origins gives `frame-ancestors 'none'`.
 */
async function embedProxy(req: NextRequest) {
  const config = await loadEmbedConfig(req.nextUrl.searchParams.get("company"), {
    base: backendBase(),
    key: process.env.BACKEND_API_KEY ?? "",
    fetch,
  });
  const res = NextResponse.next();
  res.headers.set("Content-Security-Policy", frameAncestors(config?.allowedOrigins));
  res.headers.set("Cache-Control", "no-store"); // the origin list can change at any time
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

export function proxy(req: NextRequest, event: NextFetchEvent) {
  if (isEmbedPath(req.nextUrl.pathname)) return embedProxy(req);
  return (authProxy as unknown as (r: NextRequest, e: NextFetchEvent) => Promise<Response>)(req, event);
}

export const config = {
  matcher: ["/", "/personalizar", "/admin/:path*", "/empresa/:path*", "/embed", "/embed/:path*"],
};
