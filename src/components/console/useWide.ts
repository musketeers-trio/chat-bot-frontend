import { useSyncExternalStore } from "react";

/** True from this width up (desktop workspace layouts). Server and first paint say false. */
export function useMinWidth(px: number) {
  const q = `(min-width: ${px}px)`;
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(q);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}
