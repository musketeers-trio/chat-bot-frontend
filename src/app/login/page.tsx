import type { Metadata } from "next";
import { Login } from "@/components/auth/Login";

export const metadata: Metadata = { title: "Iniciar sesión · Musk" };

export default function LoginPage() {
  return (
    <>
      <div className="ambient" aria-hidden />
      <Login />
    </>
  );
}
