"use client";

/**
 * "Pregúntale a Maker": the sidebar button and ⌘K / Ctrl+K ask whichever Maker copilot the
 * current panel mounts to open. Returns false when none answered (the caller falls back to the chat).
 */
const EVENT = "cb-copilot-open";
type Ask = { handled: boolean };

export function openCopilot(): boolean {
  const detail: Ask = { handled: false };
  window.dispatchEvent(new CustomEvent<Ask>(EVENT, { detail }));
  return detail.handled;
}

/** Mount in a copilot: called when someone asks for it. */
export function onCopilotOpen(fn: () => void) {
  const h = (e: Event) => {
    (e as CustomEvent<Ask>).detail.handled = true;
    fn();
  };
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
