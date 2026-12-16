"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Character } from "../character/Character";
import type { EmbedAppearance } from "@/lib/embed-appearance";
import { parseThemePref } from "@/lib/embed-look";
import { acceptLauncherMessage, MSG, type IframeMessage } from "@/lib/embed-protocol";
import { useEmbedTheme } from "./useEmbedTheme";
import "./embed.css";

/** The floating Maker: an animated Orb in a real button. Its eyes follow the pointer the loader forwards. */
export function EmbedLauncher({ allowedOrigins, theme, appearance }: { allowedOrigins: string[]; theme: string | null; appearance: EmbedAppearance }) {
  const [open, setOpen] = useState(false);
  const [gaze, setGaze] = useState<[number, number] | null>(null);
  const framed = useSyncExternalStore(
    () => () => undefined,
    () => window.parent !== window,
    () => true,
  );
  useEmbedTheme(parseThemePref(theme), "launcher", appearance);

  const toParent = useCallback(
    (message: IframeMessage) => {
      if (window.parent === window) return;
      for (const origin of allowedOrigins) window.parent.postMessage(message, origin);
    },
    [allowedOrigins],
  );

  useEffect(() => {
    if (window.parent === window) return;
    const onMessage = (event: MessageEvent) => {
      const m = acceptLauncherMessage(event, window.parent, allowedOrigins);
      if (!m) return;
      if (m.type === MSG.state) setOpen(m.open);
      else setGaze([m.x, m.y]);
    };
    window.addEventListener("message", onMessage);
    toParent({ type: MSG.launcherReady });
    return () => window.removeEventListener("message", onMessage);
  }, [allowedOrigins, toParent]);

  if (!framed || allowedOrigins.length === 0) return null;
  return (
    <button
      type="button"
      className="embed-launcher"
      aria-label={open ? `Cerrar el chat con ${appearance.name}` : `Abrir el chat con ${appearance.name}`}
      aria-expanded={open}
      aria-controls="musk-chat-panel"
      onClick={() => toParent({ type: MSG.toggle })}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) toParent({ type: MSG.close });
      }}
    >
      <Character state={open ? "listening" : "idle"} mood={open ? "happy" : "neutral"} size={64} interactive={false} gaze={gaze} label={appearance.name} />
    </button>
  );
}
