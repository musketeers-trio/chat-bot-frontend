"use client";

import { useEffect, useState } from "react";
import { PROVIDERS, type Provider } from "./platform";

/** One provider as the backend lists it (`GET /models`). */
export type ProviderOption = { label: string; /** Can answer chats today. */ supported: boolean; models: string[] };
export type ProviderCatalog = Record<Provider, ProviderOption>;

type Wire = { provider: string; label: string; supported: boolean; models: { id: string }[] }[];

/** What the screen shows until the backend answers (or if it cannot): the built-in list. */
const FALLBACK: ProviderCatalog = {
  openai: { ...PROVIDERS.openai, supported: false },
  anthropic: { ...PROVIDERS.anthropic, supported: false },
  google: { ...PROVIDERS.google, supported: true },
};

let cached: ProviderCatalog | undefined;

async function load(): Promise<ProviderCatalog | undefined> {
  try {
    const res = await fetch("/api/backend/models", { headers: { Accept: "application/json" }, cache: "no-store" });
    const json = (await res.json().catch(() => null)) as { data?: Wire } | null;
    if (!res.ok || !json?.data) return undefined;
    const next = { ...FALLBACK };
    for (const p of json.data) {
      // A provider the screen does not know yet is ignored; the ones it knows take the backend's data.
      if (p.provider in next) next[p.provider as Provider] = { label: p.label, supported: p.supported, models: p.models.map((m) => m.id) };
    }
    return next;
  } catch {
    return undefined;
  }
}

/** The providers and models a company can pick from, read from the backend. */
export function useProviders(): ProviderCatalog {
  const [catalog, setCatalog] = useState<ProviderCatalog>(cached ?? FALLBACK);
  useEffect(() => {
    if (cached) return;
    let live = true;
    void load().then((next) => {
      if (!next) return;
      cached = next;
      if (live) setCatalog(next);
    });
    return () => {
      live = false;
    };
  }, []);
  return catalog;
}
