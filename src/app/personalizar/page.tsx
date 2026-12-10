import type { Metadata } from "next";
import { RequireSession } from "@/components/auth/RequireSession";
import { Studio } from "@/components/studio/Studio";

export const metadata: Metadata = { title: "Personalizar · Asistente" };

export default function PersonalizarPage() {
  return (
    <>
      <div className="ambient" aria-hidden />
      <div className="top-wash" aria-hidden />
      <div className="h-dvh overflow-y-auto">
        <RequireSession needsActive>
          <Studio />
        </RequireSession>
      </div>
    </>
  );
}
