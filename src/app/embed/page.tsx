import type { Metadata } from "next";
import { Suspense } from "react";
import { EmbedChat } from "@/components/embed/EmbedChat";
import { backendBase } from "@/lib/backend";
import { parseAppearance } from "@/lib/embed-appearance";
import { loadEmbedConfig } from "@/lib/embed-config";

export const metadata: Metadata = { title: "Chat", robots: { index: false, follow: false } };

/**
 * The chat inside a host's iframe. The company comes from the URL (`?company=<id>`, not a secret);
 * its allowed origins are read here, on the server, with the platform's shared key. The matching
 * `frame-ancestors` header is set by src/proxy.ts, so only those origins can frame this page.
 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function EmbedPage({ searchParams }: { searchParams: SearchParams }) {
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
  // Unknown company or none: no origins, so no message is ever accepted (and the page cannot be framed).
  return <EmbedChat company={config?.companyId ?? ""} allowedOrigins={config?.allowedOrigins ?? []} greeting={config?.greeting ?? null} theme={config?.theme ?? null} appearance={config?.appearance ?? parseAppearance(null)} />;
}
