"use client";

import { useSyncExternalStore } from "react";
import { lookFor, parseLook, type Look } from "./assistants";

/**
 * How "Tú" looks in the office: the person walking around it. PROVISIONAL: kept in this browser, one per company.
 * Until there are user profiles on the server, it is not shared between the people of a company.
 */

const KEY = "cb.office.me.v1.";
const cache = new Map<string, Look>();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

const fallback = (accent: string): Look => ({ ...lookFor("Tú", accent), hairStyle: "corto", shirt: accent, shirtStyle: "saco", logo: false, headset: false, hat: "none", eyes: "none", scarf: false });

function read(companyId: string, accent: string): Look {
  const hit = cache.get(companyId);
  if (hit) return hit;
  let look: Look | null = null;
  try {
    const raw = localStorage.getItem(KEY + companyId);
    if (raw) look = parseLook(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    look = null;
  }
  const out = look ?? fallback(accent);
  // Only a look the person saved is kept: until then it follows the accent colour.
  if (look) cache.set(companyId, out);
  return out;
}

const SERVER: Look = fallback("#1951fc");
let lastAccent = "";
let lastDefault: Look = SERVER;

export function useMyLook(companyId: string, accent: string): Look {
  return useSyncExternalStore(
    subscribe,
    () => {
      const saved = read(companyId, accent);
      if (cache.has(companyId)) return saved;
      if (lastAccent !== accent) {
        lastAccent = accent;
        lastDefault = saved;
      }
      return lastDefault;
    },
    () => SERVER,
  );
}

export function saveMyLook(companyId: string, look: Look) {
  cache.set(companyId, look);
  try {
    localStorage.setItem(KEY + companyId, JSON.stringify(look));
  } catch {
    /* storage full or blocked: the look lasts until the page closes */
  }
  listeners.forEach((l) => l());
}
