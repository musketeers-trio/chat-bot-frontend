import { NextResponse } from "next/server";
import { auth } from "@/auth";

/**
 * First line of defense: anyone without a valid (encrypted) session cookie is sent to /login
 * before the page even loads. Role and company-status rules are still enforced by
 * <RequireSession> in the UI, and by the backend on every API call (the real boundary).
 */
export const proxy = auth((req) => {
  if (!req.auth) {
    const url = new URL("/login", req.nextUrl);
    return NextResponse.redirect(url);
  }
});

export const config = {
  matcher: ["/", "/personalizar", "/admin/:path*", "/empresa/:path*"],
};
