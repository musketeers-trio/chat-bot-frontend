import { RequireSession } from "@/components/auth/RequireSession";
import { ChatApp } from "@/components/chat/ChatApp";

export default function Home() {
  return (
    <>
      <div className="ambient" aria-hidden />
      <div className="top-wash" aria-hidden />
      <RequireSession needsActive>
        <ChatApp />
      </RequireSession>
    </>
  );
}
