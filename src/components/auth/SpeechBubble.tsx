"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useLiquidGlass } from "@/lib/liquid-glass";

const PAD_X = 36; // matches .say horizontal padding (18px each side)

/** Fit the bubble to its line (offsetWidth rounds down, so keep 2px of slack). */
function fit(b: HTMLElement, m: HTMLElement) {
  const max = Math.min(360, window.innerWidth * 0.9);
  b.style.width = `${Math.min(m.offsetWidth + 2 + PAD_X, max)}px`;
}

/**
 * What Maker says: a drop of Liquid Glass that eases to the width of each new line
 * (the text cross-fades) and trails two droplets down to Maker.
 */
export function SpeechBubble({ text }: { text: string }) {
  const box = useRef<HTMLParagraphElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  useLiquidGlass(box, { bezel: 14, depth: 22, extra: "blur(1.5px) saturate(1.7) brightness(1.06)" });

  useLayoutEffect(() => {
    const b = box.current;
    const m = measure.current;
    if (!b || !m) return;
    fit(b, m);
  }, [text]);

  // the display font can arrive after the first measure: refit when the line changes size
  useEffect(() => {
    const b = box.current;
    const m = measure.current;
    if (!b || !m) return;
    const ro = new ResizeObserver(() => fit(b, m));
    ro.observe(m);
    return () => ro.disconnect();
  }, []);

  return (
    <p ref={box} className="say" aria-live="polite">
      <span className="say__drop say__drop--a" aria-hidden />
      <span className="say__drop say__drop--b" aria-hidden />
      <span ref={measure} className="say__measure" aria-hidden>
        {text}
      </span>
      <span key={text} className="say__text">
        {text}
      </span>
    </p>
  );
}
