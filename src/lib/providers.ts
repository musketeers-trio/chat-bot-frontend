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

/** One model of a provider and whether the key can really use it. */
export type ModelCheck = { id: string; /** `null`: the provider lists it for this key but it was not tried. */ available: boolean | null; /** `provider`: not in our catalog, only the provider's own list has it. */ source: "catalog" | "provider"; /** Plain-words reason when it cannot. */ reason?: string; /** What the provider itself said, if anything. */ detail?: string };

type WireCheck = { id: string; available: boolean | null; source: "catalog" | "provider"; error?: { code: string; details?: { provider_message?: string } } };

const REASON: Record<string, string> = {
  LLM_NOT_CONFIGURED: "Tu key no tiene acceso a este modelo.",
  LLM_KEY_INVALID: "El proveedor rechazó la key.",
  LLM_QUOTA_EXCEEDED: "Sin cuota ahora mismo; puede funcionar más tarde.",
  LLM_PROVIDER_UNAVAILABLE: "El proveedor falló en este intento; vuelve a probar.",
};

/**
 * Asks the backend which models of a provider this key can really use. A provider can list a
 * model and still refuse it for a given key, so the backend tries each one with a tiny call. The
 * key is sent to be checked, not saved.
 */
export async function checkModels(provider: Provider, secret: string): Promise<{ ok: true; models: ModelCheck[] } | { ok: false; message: string }> {
  try {
    const res = await fetch("/api/backend/company/byok/models", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ provider, secret: secret.trim() }),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as { data?: { models: WireCheck[] }; error?: unknown } | null;
    if (res.status === 401) return { ok: false, message: "Tu sesión expiró. Inicia sesión de nuevo." };
    if (res.status === 422) return { ok: false, message: "Revisa la key: parece incompleta o no es válida." };
    if (!res.ok || !json?.data) return { ok: false, message: "No pudimos probar los modelos. Inténtalo de nuevo." };
    return {
      ok: true,
      models: json.data.models.map((m) => ({
        id: m.id,
        available: m.available,
        source: m.source,
        ...(m.error ? { reason: REASON[m.error.code] ?? "No respondió." } : {}),
        ...(m.error?.details?.provider_message ? { detail: m.error.details.provider_message } : {}),
      })),
    };
  } catch {
    return { ok: false, message: "No pudimos conectar con el servidor. Inténtalo de nuevo." };
  }
}

