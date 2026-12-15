"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Cycles through words in place. The box animates to the width of the
 * current word (no gaps next to short words) and sits on the same text line
 * as the words around it. Old word slides up and blurs out, new one rises in.
 */
export function RotatingWords({ words, every = 2800, className = "" }: { words: string[]; every?: number; className?: string }) {
  const [i, setI] = useState(0);
  const [widths, setWidths] = useState<number[]>([]);
  const refs = useRef<(HTMLSpanElement | null)[]>([]);

  // Measure every word (again once web fonts are ready, and on resize)
  useLayoutEffect(() => {
    const measure = () => setWidths(refs.current.map((el) => el?.offsetWidth ?? 0));
    measure();
    document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [words]);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setI((n) => (n + 1) % words.length), every);
    return () => clearInterval(id);
  }, [words.length, every]);

  const width = widths[i];

  return (
    <span
      className="relative inline-grid justify-items-start whitespace-nowrap"
      style={{
        verticalAlign: "top",
        width: width ? `${width}px` : undefined,
        transition: "width .55s cubic-bezier(.2,.9,.2,1)",
      }}
    >
      {/* screen readers get one stable phrase */}
      <span className="sr-only">{words[0]}</span>
      {words.map((w, n) => {
        const state = n === i ? "in" : n === (i - 1 + words.length) % words.length ? "out" : "idle";
        // inline on purpose: words must never stack, even with a stale stylesheet
        const style: React.CSSProperties = {
          opacity: state === "in" ? 1 : 0,
          transform: state === "in" ? "none" : state === "out" ? "translateY(-0.45em)" : "translateY(0.45em)",
          filter: state === "in" ? "none" : "blur(6px)",
          transition: "opacity .45s ease, transform .55s cubic-bezier(.2,.9,.2,1), filter .45s ease",
        };
        return (
          <span
            key={w}
            ref={(el) => {
              refs.current[n] = el;
            }}
            aria-hidden
            className={`col-start-1 row-start-1 ${className}`}
            data-state={state}
            style={style}
          >
            {w}
          </span>
        );
      })}
    </span>
  );
}
