"use client";

import { useEffect } from "react";

/**
 * Deep links into a panel section: "/empresa?s=ia", "/admin?s=empresas&f=pending".
 * Works when arriving from another page (query on load) and when already on the panel
 * (the link also fires an event, since the page does not remount).
 */
const EVENT = "cb-panel-go";
type Go = { s: string; f?: string };

export function goToPanel(go: Go) {
  window.dispatchEvent(new CustomEvent<Go>(EVENT, { detail: go }));
}
export const panelHref = (base: "/empresa" | "/admin", go: Go) => `${base}?s=${go.s}${go.f ? `&f=${go.f}` : ""}`;

export function usePanelNav(onGo: (go: Go) => void) {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const s = q.get("s");
    if (s) {
      onGo({ s, f: q.get("f") ?? undefined });
      window.history.replaceState(null, "", window.location.pathname);
    }
    const on = (e: Event) => onGo((e as CustomEvent<Go>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [onGo]);
}
