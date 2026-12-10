"use client";

import { useCallback } from "react";
import { useSettings } from "./settings";

/** A boolean UI preference. It is part of the person's saved settings (in the backend database). */
export function usePref(key: string, fallback: boolean) {
  const [settings, update] = useSettings();
  const value = settings.prefs[key] ?? fallback;
  const toggle = useCallback(() => update({ prefs: { ...settings.prefs, [key]: !value } }), [key, value, settings.prefs, update]);
  return [value, toggle] as const;
}
