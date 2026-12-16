"use client";

import "./splash.css";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { getSettings } from "@/lib/settings";
import type { Costume } from "@/lib/costumes";

/**
 * Loading screen, in two acts.
 *  1. Fill (WebGL): a glass drop fills with Maker's liquid while the app loads.
 *  2. Exit (Liquid Glass): the same drop swells across the screen and turns into a
 *     real lens (SVG displacement on backdrop-filter) as it grows: its liquid thins
 *     to clear glass, the page appears bent under its rim, then the glass melts away.
 *     One object the whole way: the WebGL drop and the DOM lens grow in lockstep.
 * Chromium gets true refraction with chromatic aberration; other browsers a frosted lens.
 */

const VERT = /* glsl */ `
  void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec2 uRes;      // drawing buffer size, device pixels
  uniform float uLevel;   // 0..1  how full the drop is
  uniform float uExit;    // 0..1  exit progress
  uniform float uGrow;    // extra radius of the drop while it swells (same units as p)
  uniform float uFace;    // 0..1 Maker's face appearing in the drop
  uniform vec3 uBg;
  uniform float uDark;
  // the chosen character: its liquid (deep, main, light, tint, accent), visor and eyes
  uniform vec3 uPal0;
  uniform vec3 uPal1;
  uniform vec3 uPal2;
  uniform vec3 uPal3;
  uniform vec3 uPal4;
  uniform vec3 uVisorA;
  uniform vec3 uVisorB;
  uniform vec3 uEye;
  uniform vec3 uEyeGlow;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + 17.1;
      a *= 0.5;
    }
    return v;
  }
  float smin(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
  }

  // Signed distance to the liquid: a wobbling body plus three droplets that orbit it,
  // merge and pull away. "calm" 0->1 smooths it into a perfect sphere (droplets sink in).
  float sdf(vec2 p, float t, float calm) {
    vec2 dir = normalize(p + 1e-5);
    float wob = (noise(dir * 1.4 + vec2(t * 0.35, -t * 0.27)) - 0.5) * 0.026 * (1.0 - calm);
    float d = length(p) - (0.26 + wob);
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float a = t * (0.5 + 0.17 * fi) + fi * 2.1;
      float rr = (0.25 + 0.04 * sin(t * 0.9 + fi * 1.7)) * (1.0 - calm);
      vec2 c = vec2(cos(a), sin(a)) * rr;
      float r = (0.04 + 0.01 * sin(t * 1.3 + fi)) * (1.0 - 0.9 * calm);
      d = smin(d, length(p - c) - r, 0.12);
    }
    return d;
  }

  float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  // Maker's palette, flowing: deep blue, blue, violet, cyan and a warm edge
  vec3 liquid(vec2 p, float t) {
    vec2 q = p * 1.6;
    // fbm hugs 0.5, so stretch it: that is what lets every color of the palette show up
    float n1 = clamp((fbm(q + vec2(t * 0.15, -t * 0.10)) - 0.5) * 2.6 + 0.5, 0.0, 1.0);
    float n2 = clamp((fbm(q * 1.3 + n1 * 1.8 + vec2(-t * 0.12, t * 0.18)) - 0.5) * 2.6 + 0.5, 0.0, 1.0);
    vec3 deep = uPal0;
    vec3 blue = uPal1;
    vec3 violet = uPal2;
    vec3 cyan = uPal3;
    vec3 warm = uPal4;
    vec3 c = mix(deep, blue, smoothstep(0.2, 0.7, n2));
    c = mix(c, violet, smoothstep(0.45, 0.85, n1) * 0.8);
    c = mix(c, cyan, smoothstep(0.55, 0.95, n2 + p.y * 0.3) * 0.9);
    c = mix(c, warm, smoothstep(0.62, 0.9, n1 * n2 * 2.0 - p.x * 0.3) * 0.35);
    // like Maker's orb: violet on the left, cyan at the bottom, a warm glow on the right
    c = mix(c, violet, smoothstep(0.05, -0.24, p.x + n1 * 0.08) * 0.6);
    c = mix(c, cyan, smoothstep(-0.06, -0.26, p.y + n2 * 0.06) * 0.6);
    c = mix(c, warm, smoothstep(0.1, 0.27, p.x) * smoothstep(-0.12, 0.12, p.y) * 0.5);
    return c;
  }

  void main() {
    float t = uTime;
    float sc = min(uRes.x, uRes.y);
    vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / sc;
    float aa = 1.5 / sc;

    float ex = clamp(uExit, 0.0, 1.0);
    float calm = smoothstep(0.0, 0.15, ex);
    float d = sdf(p, t, calm) - uGrow;

    // liquid level with a gentle sloshing surface
    float lv = clamp(uLevel, 0.0, 1.0);
    float surf = mix(-0.33, 0.48, lv)
      + sin(p.x * 9.0 + t * 3.2) * 0.012 * (1.0 - 0.6 * lv)
      + sin(p.x * 4.0 - t * 2.1 + 1.3) * 0.010;

    // pseudo-3D shading from the distance field
    float depth = clamp(-d / 0.14, 0.0, 1.0);
    vec2 e = vec2(0.004, 0.0);
    vec2 g = vec2(sdf(p + e.xy, t, calm) - sdf(p - e.xy, t, calm), sdf(p + e.yx, t, calm) - sdf(p - e.yx, t, calm)) / (2.0 * e.x);
    float lensR = 0.26 + uGrow;
    if (uGrow > 0.0) g = normalize(p + 1e-5) * smoothstep(lensR - 0.14, lensR, length(p)); // a round lens once it swells
    vec3 n = normalize(vec3(g * (1.0 - depth) * 1.1, 0.25 + depth * 1.2));
    vec3 liq = liquid(p + n.xy * 0.06, t);

    float drain = 1.0 - smoothstep(0.03, 0.4, ex);               // exit: the liquid thins to clear glass
    float under = smoothstep(surf + 0.006, surf - 0.006, p.y) * drain;
    vec3 glass = mix(uBg, liq, 0.10);
    vec3 body = mix(glass, liq, under);
    body += smoothstep(0.014, 0.0, abs(p.y - surf)) * 0.35 * drain; // meniscus
    float fres = pow(1.0 - n.z, 2.2);
    vec3 L = normalize(vec3(-0.45, 0.65, 0.6));
    float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 36.0);
    vec3 hl = fres * vec3(0.55, 0.80, 1.0) * 0.55 + spec * 0.85;
    body += hl;
    body = mix(body, body * 0.78, depth * 0.35 * under);

    // soft halo around the drop
    float glow = exp(-max(d, 0.0) * 7.0) * (1.0 - calm);
    vec3 bg = mix(uBg, uPal1, glow * mix(0.14, 0.30, uDark));

    // exit: the empty glass turns see-through (the DOM lens under it refracts the page),
    // only its rim and glints stay; the paper outside clears as the lens reaches it
    float bgA = 1.0 - smoothstep(0.35, 0.9, ex);
    float clear = (1.0 - under) * smoothstep(0.0, 0.08, ex);
    vec3 dropC = mix(body, hl, clear);
    float dropA = mix(1.0, clamp(fres * 0.9 + spec, 0.0, 1.0), clear);
    float dm = (1.0 - smoothstep(-aa, aa, d)) * (1.0 - smoothstep(0.6, 0.9, ex));

    // Maker's face floats in the drop: the dark visor, two eyes that look around and
    // blink, and a small smile. It pops in at the start and fades as the lens opens.
    float face = clamp(uFace, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.18, ex));
    if (face > 0.001) {
      vec2 fp = (p - vec2(0.0, 0.025)) / mix(0.6, 1.0, face);
      float vd = sdRoundBox(fp, vec2(0.135, 0.063), 0.063);
      float vA = (1.0 - smoothstep(-aa, aa, vd)) * face;
      vec3 visor = mix(uVisorA, uVisorB, smoothstep(0.06, -0.06, fp.y));
      visor += smoothstep(0.015, 0.055, fp.y) * smoothstep(0.12, 0.02, abs(fp.x)) * 0.14; // gloss on top
      float cyc = fract(t / 3.1 + 0.4);
      float blink = 1.0 - smoothstep(0.0, 0.035, abs(cyc - 0.05));
      float look = sin(t * 1.15) * 0.014;
      vec2 eb = vec2(0.016, mix(0.031, 0.006, blink));
      float e1 = sdRoundBox(fp - vec2(-0.05 + look, 0.01), eb, min(eb.x, eb.y));
      float e2 = sdRoundBox(fp - vec2(0.05 + look, 0.01), eb, min(eb.x, eb.y));
      float ed = min(e1, e2);
      float eyeA = 1.0 - smoothstep(-aa, aa, ed);
      float glow = exp(-max(ed, 0.0) * 70.0) * 0.45;
      vec2 sp = fp - vec2(look * 0.6, -0.032);
      float sd = abs(length(sp) - 0.017) - 0.0035;
      float smile = (1.0 - smoothstep(-aa, aa, sd)) * step(sp.y, -0.004);
      vec3 fc = visor + glow * uEyeGlow;
      fc = mix(fc, uEye, clamp(eyeA + smile * 0.9, 0.0, 1.0));
      vA *= dm;
      dropC = mix(dropC, fc, vA);
      dropA = max(dropA, vA);
    }

    vec3 pre = dropC * dm + bg * bgA * (1.0 - dropA * dm);
    float alpha = dropA * dm + bgA * (1.0 - dropA * dm);

    pre += (hash(gl_FragCoord.xy + fract(t) * 100.0) - 0.5) * 0.012 * alpha;   // dither: no banding
    gl_FragColor = vec4(pre, alpha);
  }
`;

/** Each character's liquid for the loading drop: [deep, main, light, tint, accent], visor top/bottom, eyes, eye glow */
const LOOKS: Record<Costume, { pal: [string, string, string, string, string]; visor: [string, string]; eye: string; glow: string }> = {
  liquido: { pal: ["#0a2bb0", "#1a52fc", "#7d6bff", "#38bdf7", "#ff8c80"], visor: ["#303378", "#171a42"], eye: "#ffffff", glow: "#bfd9ff" },
  burbuja: { pal: ["#9b7bff", "#7ee8ff", "#ff8fc8", "#c9f6ff", "#ffc27a"], visor: ["#6d67c2", "#2d2a66"], eye: "#ffffff", glow: "#ffffff" },
  heroe: { pal: ["#1c2180", "#3a44c4", "#5a66ec", "#8e9bff", "#ff7a6b"], visor: ["#2ff0cf", "#0a8f86"], eye: "#ffffff", glow: "#ffffff" },
  dino: { pal: ["#2a8048", "#5fcf6b", "#9be887", "#d4ff8a", "#7fe0c8"], visor: ["#2f6239", "#0f2615"], eye: "#f7ff9e", glow: "#d9ff5a" },
  mago: { pal: ["#1d1250", "#4b2fb0", "#8f6bff", "#b28cff", "#ffd86b"], visor: ["#2c1d6e", "#0c0628"], eye: "#ffe7a3", glow: "#ffc94a" },
  chef: { pal: ["#eaa178", "#ffd5b0", "#fff3e4", "#ffe7cf", "#ff8a6b"], visor: ["#7a4a2e", "#3a1d0e"], eye: "#ffffff", glow: "#ffe6c8" },
  buzo: { pal: ["#1f5fbf", "#3fb8e6", "#86e4f7", "#b4fff0", "#5fb7ff"], visor: ["#1f5c8e", "#0a2440"], eye: "#ffffff", glow: "#9ff3ff" },
  sombra: { pal: ["#0e0b18", "#261f3d", "#3d3358", "#5b3fb8", "#ff7a45"], visor: ["#1f1630", "#07050c"], eye: "#ffa05c", glow: "#ff5a1f" },
  hechicera: { pal: ["#238f8f", "#6fd8cd", "#b2f3eb", "#f7c3ee", "#bfe9ff"], visor: ["#124754", "#062a33"], eye: "#ff8ad8", glow: "#ff5ccf" },
};

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

const MIN_MS = 650; // the drop never fills faster than this, even on a fast load
const MAX_WAIT_MS = 8000; // never block the app because a font or image is slow
const EXIT_MS = 1050;
const FILTER_ID = "musk-liquid-glass";

/** Displacement map of a convex glass lens: flat in the middle, bending hard at the rim. */
function lensMap(size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(size, size);
  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / half - 1;
      const dy = (y + 0.5) / half - 1;
      const r = Math.hypot(dx, dy);
      const i = (y * size + x) * 4;
      let R = 128;
      let G = 128;
      if (r < 1 && r > 0) {
        const f = Math.pow(sstep(0.6, 1, r), 2);
        // sample toward the center: the rim magnifies and bends what is under it
        R = 128 - (dx / r) * f * 127;
        G = 128 - (dy / r) * f * 127;
      }
      img.data[i] = R;
      img.data[i + 1] = G;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

function lookUniforms(costume: Costume) {
  const l = LOOKS[costume] ?? LOOKS.liquido;
  return {
    uPal0: { value: rgb(l.pal[0]) },
    uPal1: { value: rgb(l.pal[1]) },
    uPal2: { value: rgb(l.pal[2]) },
    uPal3: { value: rgb(l.pal[3]) },
    uPal4: { value: rgb(l.pal[4]) },
    uVisorA: { value: rgb(l.visor[0]) },
    uVisorB: { value: rgb(l.visor[1]) },
    uEye: { value: rgb(l.eye) },
    uEyeGlow: { value: rgb(l.glow) },
  };
}

export function Splash() {

  const [gone, setGone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const lens = useRef<HTMLDivElement>(null);
  const feImg = useRef<SVGFEImageElement>(null);
  const dispR = useRef<SVGFEDisplacementMapElement>(null);
  const dispG = useRef<SVGFEDisplacementMapElement>(null);
  const dispB = useRef<SVGFEDisplacementMapElement>(null);

  useEffect(() => {
    const box = host.current;
    const el = root.current;
    const lensEl = lens.current;
    const img = feImg.current;
    if (!box || !el || !lensEl || !img) return;

    // No WebGL: skip the splash instead of leaving the page covered
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "high-performance" });
    } catch {
      const id = requestAnimationFrame(() => setGone(true));
      return () => cancelAnimationFrame(id);
    }
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    box.appendChild(renderer.domElement);

    // The lens: true refraction where SVG filters work as backdrop-filter (Chromium)
    const ua = navigator.userAgent;
    const refract = /Chrome|Chromium|Edg\//.test(ua) && !/CriOS|FxiOS|Firefox/.test(ua);
    img.setAttribute("href", lensMap());
    const backdrop = refract ? `url(#${FILTER_ID}) saturate(1.35) brightness(1.04)` : "blur(5px) saturate(1.5) brightness(1.04)";
    lensEl.style.setProperty("backdrop-filter", backdrop);
    lensEl.style.setProperty("-webkit-backdrop-filter", backdrop);
    const maps = [dispR.current, dispG.current, dispB.current];

    const dark = document.documentElement.dataset.theme === "dark";
    const uniforms = {
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uLevel: { value: 0 },
      uExit: { value: 0 },
      uGrow: { value: 0 },
      uFace: { value: 0 },
      uBg: { value: rgb(dark ? "#080a18" : "#f7f7f4") },
      uDark: { value: dark ? 1 : 0 },
      ...lookUniforms(getSettings().costume),
    };
    const driveLens = (k: number) => {
      const show = sstep(0, 0.12, k) * (1 - sstep(0.82, 1, k));
      const e = easeInOut(clamp01(k / 0.85));
      const minDim = Math.min(window.innerWidth, window.innerHeight);
      const r0 = 0.26 * minDim;
      const rEnd = Math.hypot(window.innerWidth, window.innerHeight) / 2 + 60;
      const r = r0 + (rEnd - r0) * e;
      uniforms.uGrow.value = r / minDim - 0.26; // the WebGL drop swells with the lens
      const wob = 0.04 * Math.sin(k * Math.PI * 3) * (1 - k); // liquid jiggle, volume kept
      const w = 2 * r * (1 + wob);
      const h = 2 * r * (1 - wob);
      lensEl.style.width = `${w}px`;
      lensEl.style.height = `${h}px`;
      lensEl.style.opacity = String(show);
      img.setAttribute("width", String(w));
      img.setAttribute("height", String(h));
      const s = Math.min(r * 0.3, 140) * (1 - sstep(0.75, 1, k));
      maps.forEach((m, i) => m?.setAttribute("scale", String(s * (1 + i * 0.07)))); // RGB split
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      blending: THREE.NoBlending, // write the shader's premultiplied color as is
      depthTest: false,
      depthWrite: false,
    });
    const geometry = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);
    const camera = new THREE.Camera();

    const resize = () => {
      renderer.setSize(box.clientWidth, box.clientHeight, false);
      renderer.getDrawingBufferSize(uniforms.uRes.value);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    // Ready = fonts and the page's own resources are in
    let ready = false;
    void Promise.all([
      document.fonts?.ready,
      new Promise<void>((res) => {
        if (document.readyState === "complete") res();
        else window.addEventListener("load", () => res(), { once: true });
      }),
    ]).then(() => {
      ready = true;
    });
    const cap = window.setTimeout(() => {
      ready = true;
    }, MAX_WAIT_MS);

    let raf = 0;
    let phase: "fill" | "exit" = "fill";
    let phaseStart = 0;
    let level = 0;
    const t0 = performance.now();
    let last = t0;
    let live = false;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsed = now - t0;
      uniforms.uTime.value = elapsed / 1000;
      uniforms.uFace.value = sstep(150, 650, elapsed);

      if (phase === "fill") {
        const go = ready && elapsed >= MIN_MS;
        // while loading it creeps toward 86%; once ready it tops up to 100%
        const target = go ? 1 : 0.86 * (1 - Math.exp(-elapsed / 380));
        level += (target - level) * (1 - Math.exp(-dt * (go ? 10 : 5)));
        uniforms.uLevel.value = level;
        if (go && level > 0.985) {
          phase = "exit";
          phaseStart = now;
          el.dataset.phase = "exit";
        }
      } else {
        uniforms.uLevel.value = 1;
        const k = clamp01((now - phaseStart) / EXIT_MS);
        uniforms.uExit.value = k;
        driveLens(k);
        if (k > 0.25) el.dataset.phase = "reveal"; // the page is showing through: let clicks reach it
        if (k >= 1) {
          setGone(true);
          return;
        }
      }

      renderer.render(scene, camera);
      if (!live) {
        // first frame is on the canvas: from now on the shader paints the background
        live = true;
        el.dataset.live = "";
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(cap);
      ro.disconnect();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  if (gone) return null;
  // keep one color channel of a displaced copy (the three copies are split slightly: chromatic aberration)
  const isolate = (ch: number) => ["1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0", "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0", "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"][ch];
  return (
    <div ref={root} className="splash" role="status" aria-live="polite" aria-label="Cargando Maker">
      <div ref={host} className="splash__gl" aria-hidden />
      <div ref={lens} className="splash__lens" aria-hidden />
      <svg className="splash__defs" aria-hidden width="0" height="0">
        <filter id={FILTER_ID} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage ref={feImg} x="0" y="0" width="300" height="300" preserveAspectRatio="none" result="map" />
          <feDisplacementMap ref={dispR} in="SourceGraphic" in2="map" scale="0" xChannelSelector="R" yChannelSelector="G" result="dr" />
          <feDisplacementMap ref={dispG} in="SourceGraphic" in2="map" scale="0" xChannelSelector="R" yChannelSelector="G" result="dg" />
          <feDisplacementMap ref={dispB} in="SourceGraphic" in2="map" scale="0" xChannelSelector="R" yChannelSelector="G" result="db" />
          <feColorMatrix in="dr" type="matrix" values={isolate(0)} result="r" />
          <feColorMatrix in="dg" type="matrix" values={isolate(1)} result="g" />
          <feColorMatrix in="db" type="matrix" values={isolate(2)} result="b" />
          <feBlend in="r" in2="g" mode="screen" result="rg" />
          <feBlend in="rg" in2="b" mode="screen" />
        </filter>
      </svg>
      <p className="splash__word" aria-hidden>
        Maker
      </p>
    </div>
  );
}
