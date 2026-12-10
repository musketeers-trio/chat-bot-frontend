"use client";

import { useCallback, useSyncExternalStore } from "react";

const EVENT = "cb-pref";

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

/** A boolean UI preference remembered in this browser. */
export function usePref(key: string, fallback: boolean) {
  const read = () => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v === "1";
    } catch {
      return fallback;
    }
  };
  const value = useSyncExternalStore(subscribe, read, () => fallback);
  const toggle = useCallback(() => {
    try {
      localStorage.setItem(key, value ? "0" : "1");
    } catch {}
    window.dispatchEvent(new Event(EVENT));
  }, [key, value]);
  return [value, toggle] as const;
}
