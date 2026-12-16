import type { Metadata } from "next";
import { RequireSession } from "@/components/auth/RequireSession";
import { Admin } from "@/components/console/Admin";

export const metadata: Metadata = { title: "Plataforma · Maker" };

export default function AdminPage() {
  return (
    <RequireSession role="super">
      <Admin />
    </RequireSession>
  );
}
