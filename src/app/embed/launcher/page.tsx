import type { Metadata } from "next";
import { Suspense } from "react";
import { EmbedLauncher } from "@/components/embed/EmbedLauncher";
import { backendBase } from "@/lib/backend";
import { parseAppearance } from "@/lib/embed-appearance";
import { loadEmbedConfig } from "@/lib/embed-config";

export const metadata: Metadata = { title: "Maker", robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The floating Maker of the host page: a tiny framed page (the loader cannot render React). It is a
 * framed route like /embed, so src/proxy.ts gives it the same per-company `frame-ancestors`.
 */
export default function LauncherPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={null}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const { company } = await searchParams;
  const config = await loadEmbedConfig(Array.isArray(company) ? company[0] : company, {
    base: backendBase(),
    key: process.env.BACKEND_API_KEY ?? "",
    fetch,
  });
  return <EmbedLauncher allowedOrigins={config?.allowedOrigins ?? []} theme={config?.theme ?? null} appearance={config?.appearance ?? parseAppearance(null)} />;
}
