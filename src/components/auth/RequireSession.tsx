"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useSession, type Role } from "@/lib/auth";
import { companyByEmail, usePlatform } from "@/lib/platform";
import { LiquidLoader } from "../LiquidLoader";

/**
 * Gate for every protected screen.
 *  - signed out                      -> /login
 *  - wrong role (`role`)             -> that role's own home
 *  - `needsActive`: a company whose approval is not "approved" (in review,
 *    rejected, suspended) never sees the product (chat, studio): it goes back to
 *    its console. This also reacts live: suspend a company and it is kicked out.
 *
 * PROTOTYPE: this only hides the UI. The real control must live in the backend:
 * every API call has to check the tenant status and the key (403 if not active).
 */
export function RequireSession({ children, role, needsActive }: { children: React.ReactNode; role?: Role; needsActive?: boolean }) {
  const session = useSession();
  const platform = usePlatform();
  const router = useRouter();

  const wrongRole = !!session && !!role && session.role !== role;
  const company = session?.role === "company" && platform ? companyByEmail(platform, session.email) : undefined;
  const blocked = !!needsActive && session?.role === "company" && !!platform && company?.status !== "approved";

  useEffect(() => {
    if (session === null) router.replace("/login");
    else if (session && wrongRole) router.replace(homeFor(session.role));
    else if (session && blocked) router.replace(homeFor(session.role));
  }, [session, wrongRole, blocked, router]);

  // while the session (or the company data) is read, or a redirect is on its way: a drop of liquid
  if (!session || wrongRole || blocked) return <LiquidLoader full />;
  if (needsActive && session.role === "company" && !platform) return <LiquidLoader full />;
  return <>{children}</>;
}
