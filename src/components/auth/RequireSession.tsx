"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/lib/auth";

/** Shows its children only to a signed-in user; everyone else goes to /login. */
export function RequireSession({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const router = useRouter();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null; // unknown yet, or on its way to /login
  return <>{children}</>;
}
