import type { Metadata } from "next";
import { Login } from "@/components/auth/Login";

export const metadata: Metadata = { title: "Solicitar acceso · Musk" };

export default function RegisterPage() {
  return (
    <>
      <div className="ambient" aria-hidden />
      <Login mode="register" />
    </>
  );
}
