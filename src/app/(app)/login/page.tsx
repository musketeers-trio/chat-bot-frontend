import type { Metadata } from "next";
import { Login } from "@/components/auth/Login";
import { googleEnabled } from "@/auth";
import { Suspense } from "react";
import { googleNotice } from "@/lib/google-notice";

export const metadata: Metadata = { title: "Iniciar sesión · Maker" };

async function WithNotice({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <Login google={googleEnabled} notice={googleNotice((await searchParams).error)} />;
}

export default function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <>
      <div className="ambient" aria-hidden />
      <Suspense fallback={<Login google={googleEnabled} />}>
        <WithNotice searchParams={searchParams} />
      </Suspense>
    </>
  );
}
