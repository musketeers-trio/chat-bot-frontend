/**
 * Character silhouettes. Each shape is a radius function r(θ) around the
 * center of a 100×100 box; we sample it and join the points with a smooth
 * Catmull-Rom curve. The same path is used as a CSS mask for the big
 * character and as a clipPath for the small SVG avatar, so eyes, mouth and
 * animations stay identical whatever the shape.
 */

export type Shape = "clasico" | "esfera" | "gatito" | "nube" | "puntas" | "peludito";

export const SHAPES: { id: Shape; label: string; hint: string }[] = [
  { id: "clasico", label: "Clásico", hint: "Redondeado" },
  { id: "esfera", label: "Esfera", hint: "Burbuja" },
  { id: "gatito", label: "Gomita", hint: "Con orejitas" },
  { id: "nube", label: "Esponjado", hint: "Como nube" },
  { id: "puntas", label: "Puntas", hint: "Suaves" },
  { id: "peludito", label: "Peludito", hint: "Tierno" },
];

const TAU = Math.PI * 2;
// θ = 0 points right, θ = -π/2 points up (SVG y grows downward)

/** Rounded square (superellipse) radius at angle θ */
const superellipse = (t: number, r: number, n: number) =>
  r / Math.pow(Math.pow(Math.abs(Math.cos(t)), n) + Math.pow(Math.abs(Math.sin(t)), n), 1 / n);

/** Soft bump centered at angle c */
const bump = (t: number, c: number, amp: number, width: number) => {
  let d = Math.atan2(Math.sin(t - c), Math.cos(t - c));
  d /= width;
  return amp * Math.exp(-d * d);
};

const RADIUS: Record<Exclude<Shape, "clasico">, { cx: number; cy: number; r: (t: number) => number; n: number }> = {
  esfera: { cx: 50, cy: 50, n: 64, r: () => 48 },
  gatito: {
    cx: 50,
    cy: 56,
    n: 200,
    r: (t) =>
      superellipse(t, 40, 2.25) * (1 + 0.04 * Math.max(0, Math.sin(t))) + // round, slightly heavier bottom
      bump(t, -Math.PI * 0.3, 17, 0.15) + // right ear
      bump(t, -Math.PI * 0.7, 17, 0.15), // left ear
  },
  nube: {
    cx: 50,
    cy: 50,
    n: 240,
    // 9 round lobes: |cos| makes the valleys pinch in, like a cloud outline
    r: (t) => 40 + 8 * Math.pow(Math.abs(Math.cos(4.5 * t)), 0.55),
  },
  puntas: {
    cx: 50,
    cy: 50,
    n: 240,
    // 9 soft spikes with round tips
    r: (t) => 36 + 12 * Math.pow((1 + Math.cos(9 * t + Math.PI / 2)) / 2, 1.25),
  },
  peludito: {
    cx: 50,
    cy: 50,
    n: 480,
    // round body + small rounded tufts of uneven size, like cotton fluff
    r: (t) =>
      43 +
      2.6 * Math.pow(Math.abs(Math.sin(16 * t)), 0.5) +
      1.4 * Math.pow(Math.abs(Math.sin(27 * t + 1.1)), 0.6) +
      0.8 * Math.sin(5 * t + 0.7),
  },
};

function catmullRom(points: [number, number][]) {
  const p = points;
  const n = p.length;
  let d = `M${p[0][0].toFixed(2)} ${p[0][1].toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n];
    const p1 = p[i];
    const p2 = p[(i + 1) % n];
    const p3 = p[(i + 2) % n];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d + "Z";
}

const cache = new Map<Shape, string>();

/** SVG path (viewBox 0 0 100 100) of the silhouette */
export function shapePath(shape: Shape): string {
  const hit = cache.get(shape);
  if (hit) return hit;
  let d: string;
  if (shape === "clasico") {
    d = "M42 0H58C83 0 100 17 100 42V58C100 83 83 100 58 100H42C17 100 0 83 0 58V42C0 17 17 0 42 0Z";
  } else {
    const { cx, cy, r, n } = RADIUS[shape];
    let pts: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU;
      pts.push([cx + r(t) * Math.cos(t), cy + r(t) * Math.sin(t)]);
    }
    // fit the silhouette inside the box (ears included), keeping proportions;
    // the body center stays where the face is drawn
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const k = Math.min(1, 98 / (Math.max(...xs) - Math.min(...xs)), 98 / (Math.max(...ys) - Math.min(...ys)));
    const ox = 50 - ((Math.max(...xs) + Math.min(...xs)) / 2) * k;
    const oy = 99 - Math.max(...ys) * k;
    pts = pts.map(([x, y]) => [x * k + ox, Math.max(1, y * k + oy)]);
    d = catmullRom(pts);
  }
  cache.set(shape, d);
  return d;
}

/** CSS mask value for the big character (null = keep the CSS border-radius) */
export function shapeMask(shape: Shape): string | null {
  if (shape === "clasico") return null;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><path d='${shapePath(shape)}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
