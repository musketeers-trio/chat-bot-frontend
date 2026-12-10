import type { BotState } from "./character/Character";

const COUNT = 14;

/**
 * Soft equalizer of light along the bottom edge: wide touching columns that
 * fade upward, their heights travelling as a slow wave. It breathes at rest
 * and gets livelier while the assistant thinks, listens or talks.
 * CSS-only (transform animations), so it costs almost nothing.
 */
export function LightBars({ mood = "idle", className = "" }: { mood?: BotState; className?: string }) {
  return (
    <div className={`light-bars ${className}`} data-mood={mood} aria-hidden>
      {Array.from({ length: COUNT }, (_, i) => (
        <span
          key={i}
          style={{
            // staggered phases make the peaks travel across the screen
            animationDelay: `${-i * 0.42}s`,
            // a little height variety so it never looks mechanical
            ["--peak" as string]: (0.75 + 0.25 * Math.sin(i * 1.7)).toFixed(3),
          }}
        />
      ))}
    </div>
  );
}
