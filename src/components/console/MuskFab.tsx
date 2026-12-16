"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Character, type BotState } from "../character/Character";
import { IconX } from "../icons";

/*
 * Maker's floating bubble. It never takes room from the page; to make sure it gets noticed it pulses,
 * shows a count of what needs attention and, a moment after the screen opens, says it out loud in
 * a small speech bubble. The bubble shows once per message per browser tab (sessionStorage is only
 * a convenience here: if it is unavailable the bubble just shows again).
 */

const seen = (key: string) => {
  try {
    return sessionStorage.getItem(`cb.nudge.${key}`) === "1";
  } catch {
    return false;
  }
};
const markSeen = (key: string) => {
  try {
    sessionStorage.setItem(`cb.nudge.${key}`, "1");
  } catch {}
};

export function MuskFab({
  badge,
  nudge,
  nudgeKey,
  tip,
  state = "idle",
  mood = "neutral",
  onOpen,
}: {
  /** Number of things waiting; shown on the bubble */
  badge?: number;
  /** What Maker says out loud; no text, no speech bubble */
  nudge?: string;
  /** Changes when the message changes, so the new message is shown again */
  nudgeKey?: string;
  tip: string;
  state?: BotState;
  mood?: "neutral" | "happy";
  onOpen: () => void;
}) {
  const [say, setSay] = useState(false);
  const key = nudgeKey ?? nudge ?? "";

  useEffect(() => {
    if (!nudge || seen(key)) return;
    const on = setTimeout(() => setSay(true), 1200);
    const off = setTimeout(() => {
      setSay(false);
      markSeen(key);
    }, 11000);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [nudge, key]);

  const dismiss = () => {
    setSay(false);
    markSeen(key);
  };
  const open = () => {
    dismiss();
    onOpen();
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      {say && nudge && (
        <div className="cpsay glass" role="status">
          <button type="button" className="cpsay__text" onClick={open}>
            {nudge}
          </button>
          <button type="button" className="cpsay__x" aria-label="Cerrar aviso" onClick={dismiss}>
            <IconX size={14} />
          </button>
        </div>
      )}
      <button
        type="button"
        className="cpfab glass"
        data-attn={!!badge || say}
        data-tour="copilot"
        data-tip={tip}
        data-tip-pos="top"
        data-tip-align="end"
        aria-label={tip}
        onClick={open}
      >
        <span className="cpfab__ring" aria-hidden />
        <Character state={state} mood={mood} size={52} interactive={false} />
        {!!badge && <span className="cpfab__dot">{badge}</span>}
      </button>
    </>,
    document.body,
  );
}
