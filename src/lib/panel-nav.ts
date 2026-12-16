"use client";

import { useEffect } from "react";

/**
 * The panels keep their section in the address bar: "/admin/empresas", "/empresa/keys",
 * with an optional filter or ticket as "?f=pending". The panel is one page, so moving between
 * sections never reloads: it pushes the URL (back/forward work) and updates the screen.
 * Old links ("/admin?s=empresas") still work and are rewritten to the new form.
 */
const EVENT = "cb-panel-go";
export type PanelBase = "/empresa" | "/admin";
type Go = { s: string; f?: string };
type Ask = Go & { handled?: boolean };

/** Ask the mounted panel to open a section (also used by buttons and notifications inside it). */
export function goToPanel(go: Go): boolean {
  const detail: Ask = { ...go };
  window.dispatchEvent(new CustomEvent<Ask>(EVENT, { detail }));
  return !!detail.handled;
}

/** Runs `cb` every time the sidebar (or any button) asks for section `s`, even when it is already open. */
export function onPanelGo(s: string, cb: () => void): () => void {
  const on = (e: Event) => {
    if ((e as CustomEvent<Ask>).detail?.s === s) cb();
  };
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
}

export const panelHref = (base: PanelBase, go: Go) =>
  `${base}${go.s && go.s !== "resumen" ? `/${go.s}` : ""}${go.f ? `?f=${encodeURIComponent(go.f)}` : ""}`;

/** Old section names that now live elsewhere. */
const ALIAS: Record<string, string> = { actividad: "logs", embeber: "sitio" };

function read(base: PanelBase): Go {
  const rest = window.location.pathname.slice(base.length).split("/").filter(Boolean)[0];
  const q = new URLSearchParams(window.location.search);
  const s = rest ?? q.get("s") ?? "resumen";
  return { s: ALIAS[s] ?? s, f: q.get("f") ?? undefined };
}

export function usePanelNav(base: PanelBase, onGo: (go: Go) => void) {
  useEffect(() => {
    const here = read(base);
    onGo(here);
    const canonical = panelHref(base, here);
    if (canonical !== window.location.pathname + window.location.search) window.history.replaceState(null, "", canonical);

    const onEvent = (e: Event) => {
      const ask = (e as CustomEvent<Ask>).detail;
      ask.handled = true;
      const go = { s: ask.s, f: ask.f };
      const url = panelHref(base, go);
      if (url !== window.location.pathname + window.location.search) window.history.pushState(null, "", url);
      onGo(go);
    };
    const onPop = () => onGo(read(base));
    window.addEventListener(EVENT, onEvent);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener(EVENT, onEvent);
      window.removeEventListener("popstate", onPop);
    };
  }, [base, onGo]);
}
