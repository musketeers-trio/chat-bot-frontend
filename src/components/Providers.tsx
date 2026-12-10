"use client";

import { SessionProvider } from "next-auth/react";
import { useEffect } from "react";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // The session used to live here in plain text; it is now an encrypted cookie. Clean up the old copy.
    try {
      localStorage.removeItem("cb.session.v1");
    } catch {}
  }, []);
  return <SessionProvider refetchOnWindowFocus>{children}</SessionProvider>;
}
