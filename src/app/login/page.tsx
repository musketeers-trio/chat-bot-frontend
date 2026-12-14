import type { Metadata } from "next";
import { Login } from "@/components/auth/Login";
import { googleEnabled } from "@/auth";

export const metadata: Metadata = { title: "Iniciar sesión · Musk" };

export default function LoginPage() {
  return (
    <>
      <div className="ambient" aria-hidden />
      <Login google={googleEnabled} />
    </>
  );
}
