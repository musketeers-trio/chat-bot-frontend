"use client";

import { useEffect, type RefObject } from "react";

/**
 * Liquid Glass: the same material as the loading screen, for any element.
 * The element's backdrop is bent at its rim like the edge of a glass slab
 * (SVG displacement map used as a backdrop-filter, with a slight RGB split).
 * Chromium only; elsewhere the element keeps its CSS frosted fallback.
 */

const NS = "http://www.w3.org/2000/svg";
const DEFS_ID = "liquid-glass-defs";
let count = 0;

export function supportsRefraction() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /Chrome|Chromium|Edg\//.test(ua) && !/CriOS|FxiOS|Firefox/.test(ua);
}

function defs() {
  let svg = document.getElementById(DEFS_ID) as SVGSVGElement | null;
  if (!svg) {
    svg = document.createElementNS(NS, "svg");
    svg.id = DEFS_ID;
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
    document.body.appendChild(svg);
  }
  return svg;
}

function node(tag: string, attrs: Record<string, string | number>) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

const ISOLATE = [
  "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
  "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0",
  "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0",
];

function makeFilter(id: string, depth: number) {
  const filter = node("filter", { id, x: "0%", y: "0%", width: "100%", height: "100%", "color-interpolation-filters": "sRGB" });
  const img = node("feImage", { x: 0, y: 0, width: 1, height: 1, preserveAspectRatio: "none", result: "map" });
  filter.appendChild(img);
  ["r", "g", "b"].forEach((c, i) => {
    filter.appendChild(
      node("feDisplacementMap", { in: "SourceGraphic", in2: "map", scale: depth * (1 + i * 0.05), xChannelSelector: "R", yChannelSelector: "G", result: `d${c}` }),
    );
    filter.appendChild(node("feColorMatrix", { in: `d${c}`, type: "matrix", values: ISOLATE[i], result: c }));
  });
  filter.appendChild(node("feBlend", { in: "r", in2: "g", mode: "screen", result: "rg" }));
  filter.appendChild(node("feBlend", { in: "rg", in2: "b", mode: "screen" }));
  defs().appendChild(filter);
  return { filter, img };
}

/** Displacement map of a rounded-rect glass slab: flat inside, bending inward along a bezel. */
function bezelMap(w: number, h: number, radius: number, bezel: number) {
  const s = Math.min(0.5, 400 / Math.max(w, h));
  const W = Math.max(2, Math.round(w * s));
  const H = Math.max(2, Math.round(h * s));
  const r = Math.min(radius * s, W / 2, H / 2);
  const b = Math.max(1, bezel * s);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(W, H);
  const hx = W / 2 - r;
  const hy = H / 2 - r;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5 - W / 2;
      const py = y + 0.5 - H / 2;
      const ax = Math.abs(px) - hx;
      const ay = Math.abs(py) - hy;
      let d: number;
      let nx = 0;
      let ny = 0;
      if (ax > 0 && ay > 0) {
        const L = Math.hypot(ax, ay);
        d = L - r;
        nx = (ax / L) * Math.sign(px);
        ny = (ay / L) * Math.sign(py);
      } else if (ax > ay) {
        d = ax - r;
        nx = Math.sign(px);
      } else {
        d = ay - r;
        ny = Math.sign(py);
      }
      const t = -d; // depth inside the edge
      let R = 128;
      let G = 128;
      if (t >= 0 && t < b) {
        const f = (1 - t / b) ** 2;
        R = 128 - nx * f * 127;
        G = 128 - ny * f * 127;
      }
      const i = (y * W + x) * 4;
      img.data[i] = R;
      img.data[i + 1] = G;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

type Options = {
  /** Width of the bending rim, px */
  bezel?: number;
  /** How far the rim bends the backdrop, px */
  depth?: number;
  /** Extra backdrop-filter functions after the refraction (blur, saturate…) */
  extra?: string;
};

export function useLiquidGlass(ref: RefObject<HTMLElement | null>, { bezel = 16, depth = 24, extra = "saturate(1.5)" }: Options = {}) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !supportsRefraction()) return; // CSS fallback stays in charge
    const id = `liquid-glass-${++count}`;
    const { filter, img } = makeFilter(id, depth);

    let timer = 0;
    let lastKey = "";
    const regenerate = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h) return;
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      const key = `${w}x${h}r${radius}`;
      if (key === lastKey) return;
      lastKey = key;
      img.setAttribute("href", bezelMap(w, h, radius, bezel));
    };
    const onResize = () => {
      // stretch the current map right away, redraw it once the size settles
      img.setAttribute("width", String(el.offsetWidth));
      img.setAttribute("height", String(el.offsetHeight));
      clearTimeout(timer);
      timer = window.setTimeout(regenerate, 90);
    };
    onResize();
    regenerate();
    const ro = new ResizeObserver(onResize);
    ro.observe(el);

    const value = `url(#${id}) ${extra}`;
    el.style.setProperty("backdrop-filter", value);
    el.style.setProperty("-webkit-backdrop-filter", value);

    return () => {
      clearTimeout(timer);
      ro.disconnect();
      filter.remove();
      el.style.removeProperty("backdrop-filter");
      el.style.removeProperty("-webkit-backdrop-filter");
    };
  }, [ref, bezel, depth, extra]);
}
