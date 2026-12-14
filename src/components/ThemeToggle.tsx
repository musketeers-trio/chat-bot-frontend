"use client";

import { useSyncExternalStore } from "react";
import { IconMoon, IconSun } from "./icons";

type Theme = "dark" | "light";
const EVENT = "cb-theme";

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
const getTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

/** Switches the app theme and remembers it. */
export function setTheme(next: Theme) {
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("cb.theme", next);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

/** Current theme, reactive. */
export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme, () => "light" as Theme);
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => "light" as Theme);
  const next: Theme = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className="glass glass-hover grid size-10 place-items-center rounded-full text-muted hover:text-fg"
      aria-label={`Cambiar a tema ${next === "dark" ? "oscuro" : "claro"}`}
      data-tip={`Cambiar a tema ${next === "dark" ? "oscuro" : "claro"}`}
      data-tip-pos="bottom"
    >
      {theme === "dark" ? <IconSun /> : <IconMoon />}
    </button>
  );
}

/** Runs before paint so the saved theme never flashes. Light by default. */
export const themeScript = `try{var t=localStorage.getItem("cb.theme");document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}`;
