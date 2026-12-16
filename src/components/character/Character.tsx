"use client";

import { useSettings } from "@/lib/settings";
import type { Costume } from "@/lib/costumes";
import { Orb, OrbAvatar } from "./Orb";

export type BotState = "idle" | "listening" | "thinking" | "speaking";

type Props = {
  state: BotState;
  size?: number;
  /** Eyes follow the pointer (chat only). */
  interactive?: boolean;
  mood?: "neutral" | "happy" | "ouch";
  className?: string;
  onClick?: () => void;
  label?: string;
  /** Plays the entrance animation on mount. */
  intro?: boolean;
  /** Outfit; defaults to the one chosen in settings */
  costume?: Costume;
  /** Look at a fixed point (-1..1 on each axis) */
  gaze?: [number, number] | null;
};

/** The assistant (Maker), wearing the costume chosen in settings. */
export function Character({ costume, ...props }: Props) {
  const [settings] = useSettings();
  return <Orb {...props} costume={costume ?? settings.costume} />;
}

/** Tiny static avatar for message rows and the sidebar. */
export function BotAvatar({ size = 28 }: { size?: number }) {
  const [{ costume }] = useSettings();
  return <OrbAvatar size={size} costume={costume} />;
}
