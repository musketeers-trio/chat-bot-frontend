"use client";

import { useEffect } from "react";
import { accentVars, seedEmbedSettings, toneVars } from "@/lib/settings";
import { isHexColor, type EmbedAppearance } from "@/lib/embed-appearance";
import { resolveTheme, type EmbedThemePref } from "@/lib/embed-look";

/**
 * Look of an embed page: the company's theme (light, dark or auto = follow the visitor) and its saved
 * appearance (costume, season, tone and accent). No settings are read from the backend: there is no
 * signed-in person inside a host's iframe. The accent is only ever set as a CSS variable after it was
 * checked to be a six-digit hex.
 */
export function useEmbedTheme(pref: EmbedThemePref, kind: "chat" | "launcher", look: EmbedAppearance) {
  // Before the first paint of the Orb: it reads the costume and season from the settings store.
  if (typeof window !== "undefined") seedEmbedSettings({ costume: look.costume, season: look.season, tone: look.tone, accent: look.accent, header: look.header });

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.embed = kind;
    root.dataset.header = look.header;
    if (isHexColor(look.accent)) {
      for (const [k, v] of Object.entries({ ...accentVars(look.accent), ...toneVars(look.accent) })) root.style.setProperty(k, v);
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => (root.dataset.theme = resolveTheme(pref, mq.matches));
    apply();
    mq.addEventListener("change", apply);
    return () => {
      mq.removeEventListener("change", apply);
      delete root.dataset.embed;
    };
  }, [pref, kind, look.accent, look.header]);
}
