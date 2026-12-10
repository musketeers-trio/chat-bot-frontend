"use client";

import { SessionProvider } from "next-auth/react";
import { Season } from "./Season";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider refetchOnWindowFocus>
      {children}
      <Season />
    </SessionProvider>
  );
}
