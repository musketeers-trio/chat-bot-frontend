/**
 * Loading: three drops of liquid that orbit, merge and split (an SVG "goo" filter
 * fuses them where they touch). `full` centers it on the screen.
 */
export function LiquidLoader({ full = false, label = "Cargando" }: { full?: boolean; label?: string }) {
  return (
    <div className={full ? "lloader lloader--full" : "lloader"} role="status" aria-label={label}>
      <span className="lloader__goo" aria-hidden>
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

/** Shared SVG filters, rendered once (Providers). */
export function LiquidDefs() {
  return (
    <svg aria-hidden width="0" height="0" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      <filter id="goo" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="3.2" result="b" />
        <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" />
      </filter>
      {/* gel: gives costume pieces the same liquid volume as the character */}
      <filter id="musk-gel" x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceAlpha" stdDeviation="2.4" result="b" />
        <feSpecularLighting in="b" surfaceScale="5" specularConstant="1.15" specularExponent="26" lightingColor="#ffffff" result="spec">
          <feDistantLight azimuth="235" elevation="52" />
        </feSpecularLighting>
        <feComposite in="spec" in2="SourceAlpha" operator="in" result="specIn" />
        <feOffset in="b" dx="0" dy="-2.4" result="up" />
        <feComposite in="SourceAlpha" in2="up" operator="out" result="rim" />
        <feFlood floodColor="#000000" floodOpacity="0.28" />
        <feComposite in2="rim" operator="in" result="rimDark" />
        <feGaussianBlur in="rimDark" stdDeviation="1.44" result="rimSoft" />
        <feComposite in="rimSoft" in2="SourceAlpha" operator="in" result="rimIn" />
        <feMerge>
          <feMergeNode in="SourceGraphic" />
          <feMergeNode in="rimIn" />
        </feMerge>
        <feComposite in2="specIn" operator="arithmetic" k1="0" k2="1" k3="0.8" k4="0" result="lit" />
        <feComposite in="lit" in2="SourceAlpha" operator="in" />
      </filter>
      <filter id="musk-gel-s" x="-25%" y="-25%" width="150%" height="150%" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceAlpha" stdDeviation="0.9" result="b" />
        <feSpecularLighting in="b" surfaceScale="3" specularConstant="1.15" specularExponent="26" lightingColor="#ffffff" result="spec">
          <feDistantLight azimuth="235" elevation="52" />
        </feSpecularLighting>
        <feComposite in="spec" in2="SourceAlpha" operator="in" result="specIn" />
        <feOffset in="b" dx="0" dy="-0.9" result="up" />
        <feComposite in="SourceAlpha" in2="up" operator="out" result="rim" />
        <feFlood floodColor="#000000" floodOpacity="0.28" />
        <feComposite in2="rim" operator="in" result="rimDark" />
        <feGaussianBlur in="rimDark" stdDeviation="0.54" result="rimSoft" />
        <feComposite in="rimSoft" in2="SourceAlpha" operator="in" result="rimIn" />
        <feMerge>
          <feMergeNode in="SourceGraphic" />
          <feMergeNode in="rimIn" />
        </feMerge>
        <feComposite in2="specIn" operator="arithmetic" k1="0" k2="1" k3="0.8" k4="0" result="lit" />
        <feComposite in="lit" in2="SourceAlpha" operator="in" />
      </filter>
    </svg>
  );
}
