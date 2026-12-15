import { Ambient } from "@/components/Ambient";
import { RequireSession } from "@/components/auth/RequireSession";
import { ChatApp } from "@/components/chat/ChatApp";

export default function Home() {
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
