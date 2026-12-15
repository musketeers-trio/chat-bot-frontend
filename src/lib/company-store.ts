"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * A small per-company store on top of localStorage. The company id is part of the key
 * (`cb.<name>.v<version>.<companyId>`), so one company can never read or change another's data.
 *
 * PROTOTYPE: the real isolation is the backend's (tenant_id on every row, taken from the session).
 * This only keeps the demo honest: nothing here is ever looked up without a company id.
 */

const ID = /^[a-z0-9_-]{1,48}$/i;

export function companyStore<T>(name: string, version: number, parse: (raw: unknown) => T, empty: T) {
  const cache = new Map<string, T>();
  const key = (id: string) => `cb.${name}.v${version}.${id}`;
  const EVENT = `cb-${name}`;

  function read(id: string): T {
    if (!ID.test(id)) return empty;
    const hit = cache.get(id);
    if (hit) return hit;
    let v = empty;
    try {
      const raw = localStorage.getItem(key(id));
      if (raw) v = parse(JSON.parse(raw));
    } catch {}
    cache.set(id, v);
    return v;
  }

  /** Returns false when the browser refused to save (storage full). The change still lives until reload. */
  function write(id: string, next: T): boolean {
    if (!ID.test(id)) return false;
    cache.set(id, next);
    let ok = true;
    try {
      localStorage.setItem(key(id), JSON.stringify(next));
    } catch {
      ok = false;
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: id }));
    return ok;
  }

  const update = (id: string, fn: (t: T) => T) => write(id, fn(read(id)));

  function useStore(id: string): T {
    const subscribe = useCallback(
      (cb: () => void) => {
        const onEvent = (e: Event) => (e as CustomEvent<string>).detail === id && cb();
        const onStorage = (e: StorageEvent) => {
          if (e.key === key(id)) {
            cache.delete(id);
            cb();
          }
        };
        window.addEventListener(EVENT, onEvent);
        window.addEventListener("storage", onStorage);
        return () => {
          window.removeEventListener(EVENT, onEvent);
          window.removeEventListener("storage", onStorage);
        };
      },
      [id],
    );
    return useSyncExternalStore(subscribe, () => read(id), () => empty);
  }

  return { read, write, update, useStore };
}

export type Outcome<T = undefined> = { ok: true; data: T } | { ok: false; message: string };
export const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
export const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.slice(0, max) : fallback);
export const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback);
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
