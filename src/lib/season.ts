"use client";

import { useSyncExternalStore } from "react";
import { useSettings } from "./settings";

/** Seasonal look. "auto" switches itself on and off by date. */
export type SeasonPref = "auto" | "navidad" | "off";
export type Season = "navidad";

export const SEASON_PREFS: { id: SeasonPref; label: string; hint: string }[] = [
  { id: "auto", label: "Automática", hint: "Navidad del 1 dic al 6 ene" },
  { id: "navidad", label: "Navidad", hint: "Siempre encendida" },
  { id: "off", label: "Apagada", hint: "Sin decoración" },
];

/** December, plus the first days of January (until Epiphany) */
export const isChristmas = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);

export function activeSeason(pref: SeasonPref, now = new Date()): Season | null {
  if (pref === "off") return null;
  if (pref === "navidad") return "navidad";
  return isChristmas(now) ? "navidad" : null;
}

const noop = () => () => {};

/** Current season. Decided in the browser only (the date must not be frozen at build time). */
export function useSeason(): Season | null {
  const [s] = useSettings();
  return useSyncExternalStore(
    noop,
    () => activeSeason(s.season),
    () => null,
  );
}
