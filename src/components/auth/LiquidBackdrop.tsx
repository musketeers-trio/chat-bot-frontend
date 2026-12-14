"use client";

// The backdrop is shared by the whole app now: see components/LiquidBackdrop.tsx
import LiquidBackdrop from "../LiquidBackdrop";

export default function LoginBackdrop(props: { vibe: import("../LiquidBackdrop").Vibe; dark: boolean }) {
  return <LiquidBackdrop {...props} className="login__liquid" />;
}
