"use client";

import { useEffect } from "react";
import { useSeason } from "@/lib/season";

// Fixed layout for the flakes (no randomness: same on every render)
const FLAKES = Array.from({ length: 38 }, (_, i) => ({
  x: (i * 37) % 100,
  s: 2 + ((i * 7) % 5),
  d: 11 + ((i * 13) % 12),
  delay: -((i * 29) % 23),
  dx: ((i * 17) % 60) - 30,
  o: 0.35 + ((i * 11) % 6) / 10,
}));

/** Applies the current season to the page (colors) and lets the snow fall. */
export function Season() {
  const season = useSeason();
  useEffect(() => {
    const root = document.documentElement;
    if (season) root.dataset.season = season;
    else delete root.dataset.season;
  }, [season]);

  if (season !== "navidad") return null;
  return (
    <div className="snow" aria-hidden>
      {FLAKES.map((f, i) => (
        <i
          key={i}
          style={
            {
              "--x": `${f.x}%`,
              "--s": `${f.s}px`,
              "--d": `${f.d}s`,
              "--delay": `${f.delay}s`,
              "--dx": `${f.dx}px`,
              "--o": f.o,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
