"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Ambient } from "@/components/Ambient";
import { RequireSession } from "@/components/auth/RequireSession";
import { ChatApp } from "@/components/chat/ChatApp";
import { useSession } from "@/lib/auth";

/**
 * Companies chat inside their panel (area "Chat"), so the standalone chat is not a destination
 * for them anymore: any link or bookmark to "/" lands on /empresa/chat. Super admins keep it.
 */
export default function Home() {
  const router = useRouter();
  const session = useSession();
  const toPanel = session?.role === "company";
  useEffect(() => {
    if (toPanel) router.replace("/empresa/chat");
  }, [toPanel, router]);
  if (toPanel) return null;
  return (
    <>
      <Ambient />
      <div className="top-wash" aria-hidden />
      <RequireSession needsActive>
        <ChatApp />
      </RequireSession>
    </>
  );
}
