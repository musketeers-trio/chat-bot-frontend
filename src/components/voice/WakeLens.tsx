"use client";

import { useId, useState } from "react";

const SIZE = 320; // lens diameter in px (the animation scales it)

/**
 * Displacement map for a convex glass lens: each pixel stores, in its red
 * and green channels, how far to push the background in x and y. Neutral in
 * the middle, bending hard near the rim, like a real drop of glass.
 */
function lensMap(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const img = g.createImageData(size, size);
  const r = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - r) / r;
      const dy = (y - r) / r;
      const d = Math.hypot(dx, dy);
      const i = (y * size + x) * 4;
      // magnification grows toward the edge (cubic), zero outside the lens
      const k = d < 1 ? Math.pow(d, 3) : 0;
      img.data[i] = 128 - dx * k * 127;
      img.data[i + 1] = 128 - dy * k * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

/**
 * "Hola Maker" entrance: a liquid-glass lens rises from the bottom, refracting
 * what is behind it (with a chromatic rim), and shrinks into the character. Purely decorative.
 */
export function WakeLens() {
  const id = useId().replace(/:/g, "");
  // only ever mounted in the browser (voice mode opens on interaction)
  const [map] = useState(() => (typeof document === "undefined" ? null : lensMap(SIZE)));

  return (
    <div className="wake-lens-stage" aria-hidden>
      {map && (
        <svg width="0" height="0" className="absolute">
          <filter id={`lens-${id}`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feImage href={map} x="0" y="0" width={SIZE} height={SIZE} result="map" preserveAspectRatio="none" />
            {/* one displacement pass per frame keeps it smooth; the rainbow
                edge comes from a cheap CSS ring (.wake-lens__rim) */}
            <feDisplacementMap in="SourceGraphic" in2="map" scale="52" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}

      <div
        className="wake-lens"
        style={
          {
            width: SIZE,
            height: SIZE,
            "--lens-filter": map ? `url(#lens-${id})` : "blur(6px) saturate(1.4)",
          } as React.CSSProperties
        }
      >
        <span className="wake-lens__rim" />
        <span className="wake-lens__shine" />
      </div>

    </div>
  );
}
