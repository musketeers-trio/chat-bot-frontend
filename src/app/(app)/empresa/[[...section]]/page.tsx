import type { Metadata } from "next";
import { RequireSession } from "@/components/auth/RequireSession";
import { Company } from "@/components/console/Company";

export const metadata: Metadata = { title: "Consola de empresa · Maker" };

export default function CompanyPage() {
  return (
    <RequireSession role="company">
      <Company />
    </RequireSession>
  );
}
