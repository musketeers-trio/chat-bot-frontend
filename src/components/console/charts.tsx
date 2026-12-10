"use client";

/* Tiny SVG/CSS charts. They only draw data we really have; no invented numbers. */

export type Seg = { label: string; value: number; color: string };

/** Donut with a number in the middle and a legend. */
export function Donut({ segments, centerN, centerLabel }: { segments: Seg[]; centerN: string | number; centerLabel: string }) {
  const total = segments.reduce((a, s) => a + s.value, 0);
  const R = 46;
  const C = 2 * Math.PI * R;
  const gap = total > 0 && segments.filter((s) => s.value > 0).length > 1 ? 5 : 0;
  let acc = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 120 120" role="img" aria-label={`${centerLabel}: ${segments.map((s) => `${s.value} ${s.label}`).join(", ")}`}>
        <circle cx="60" cy="60" r={R} fill="none" stroke="color-mix(in oklab, var(--fg) 9%, transparent)" strokeWidth="13" />
        {total > 0 &&
          segments
            .filter((s) => s.value > 0)
            .map((s) => {
              const len = (s.value / total) * C;
              const el = (
                <circle
                  key={s.label}
                  cx="60"
                  cy="60"
                  r={R}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="13"
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(0.1, len - gap)} ${C}`}
                  strokeDashoffset={-acc}
                  transform="rotate(-90 60 60)"
                />
              );
              acc += len;
              return el;
            })}
        <text x="60" y="61" textAnchor="middle" className="donut__n">
          {centerN}
        </text>
        <text x="60" y="78" textAnchor="middle" className="donut__l">
          {centerLabel}
        </text>
      </svg>
      <ul className="donut__legend">
        {segments.map((s) => (
          <li key={s.label}>
            <i style={{ background: s.color }} />
            <span>{s.label}</span>
            <b>{s.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Vertical pill gauges (one per item). `pct` is 0..100. */
export function VBars({ items }: { items: { label: string; pct: number; value: string; tip?: string }[] }) {
  return (
    <div className="vbars" role="list">
      {items.map((it) => (
        <div key={it.label} className="vbars__col" role="listitem" aria-label={`${it.label}: ${it.value}`} data-tip={it.tip ?? `${it.label}: ${it.value}`} data-tip-pos="top">
          <span className="vbars__v">{it.value}</span>
          <span className="vbars__track">
            <i style={{ height: `${Math.max(6, Math.min(100, it.pct))}%` }} />
          </span>
          <span className="vbars__l">{it.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Seven columns of dots: how much happened each day. The busiest day is highlighted. */
export function DotWeek({ days }: { days: { label: string; n: number }[] }) {
  const MAX = 6;
  const peak = Math.max(0, ...days.map((d) => d.n));
  return (
    <div className="dotweek" role="list">
      {days.map((d) => (
        <div key={d.label} className="dotweek__col" role="listitem" aria-label={`${d.label}: ${d.n} eventos`} data-tip={`${d.n} ${d.n === 1 ? "evento" : "eventos"}`} data-tip-pos="top">
          <span className="dotweek__stack">
            {Array.from({ length: MAX }).map((_, i) => (
              <i key={i} data-on={i < Math.min(MAX, d.n)} data-peak={d.n > 0 && d.n === peak} />
            ))}
          </span>
          <span className="dotweek__l">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
