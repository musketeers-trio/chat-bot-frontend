"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

/** How the liquid feels: calm, stirred by typing, busy while thinking, coral on error, mint on success. */
export type Vibe = "idle" | "typing" | "thinking" | "error" | "ok";

/**
 * App backdrop (login, chat, panels): the loading screen's liquid, spread out and
 * slowed down into a living wallpaper for the glass to refract. Pool colors follow
 * the brand (--accent, --accent-2, --c4) and the theme follows <html data-theme>. Big soft pools of Maker's palette drift,
 * lean toward the pointer and react to the form (typing stirs them, an error warms
 * them to coral, success turns them mint). Rendered at low resolution: it is soft anyway.
 */

const TARGET: Record<Vibe, { speed: number; stir: number; mood: number; tint: string }> = {
  idle: { speed: 0.35, stir: 1, mood: 0, tint: "#38bdf8" },
  typing: { speed: 0.6, stir: 1.35, mood: 0, tint: "#38bdf8" },
  thinking: { speed: 1.4, stir: 1.7, mood: 0, tint: "#38bdf8" },
  error: { speed: 1.1, stir: 1.6, mood: 1, tint: "#ff6b57" },
  ok: { speed: 0.8, stir: 1.2, mood: 1, tint: "#1fcf94" },
};

const VERT = /* glsl */ `
  void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec2 uRes;
  uniform vec2 uPointer;   // -1..1
  uniform float uStir;
  uniform float uMood;     // 0..1 how much the mood tint takes over
  uniform vec3 uTint;
  uniform float uDark;
  uniform vec3 uBlue;
  uniform vec3 uCyan;
  uniform vec3 uViolet;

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

  // one soft pool of liquid on a slow lissajous path
  float pool(vec2 p, vec2 c, float r) {
    vec2 d = p - c;
    return exp(-dot(d, d) / (r * r));
  }

  void main() {
    float t = uTime;
    float sc = min(uRes.x, uRes.y);
    vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / sc;
    vec2 aspect = uRes / sc;

    // domain warp: the pools melt into each other instead of reading as circles
    vec2 w = vec2(fbm(p * 1.3 + vec2(t * 0.20, -t * 0.15)), fbm(p * 1.3 + vec2(-t * 0.17, t * 0.22) + 7.3)) - 0.5;
    vec2 q = p + w * 0.45 * uStir;
    vec2 lean = uPointer * vec2(0.10, -0.08);

    vec3 blue = uBlue;
    vec3 deep = blue * 0.45;
    vec3 violet = uViolet;
    vec3 cyan = mix(uCyan, uTint, uMood);
    vec3 warm = mix(vec3(1.0, 0.55, 0.50), uTint, uMood * 0.6);

    vec3 base = mix(vec3(0.933, 0.941, 0.961), vec3(0.031, 0.039, 0.094), uDark);
    float x = aspect.x * 0.5;
    float y = aspect.y * 0.5;

    // Light ("Liquid calmo"): porcelain, three soft pools held at the edges, the middle
    // stays calm and neutral so the glass and the content read clearly.
    vec3 lc = base;
    lc = mix(lc, blue,   pool(q, vec2(-x * 0.95 + sin(t * 0.20) * 0.06, y * 0.95 + cos(t * 0.17) * 0.05) + lean, 0.34) * 0.34);
    lc = mix(lc, cyan,   pool(q, vec2( x * 1.00 + cos(t * 0.15) * 0.06, y * 0.25 + sin(t * 0.21) * 0.06) + lean, 0.30) * 0.26);
    lc = mix(lc, violet, pool(q, vec2(-x * 0.10 + sin(t * 0.13) * 0.12, -y * 1.05 + cos(t * 0.19) * 0.05) + lean, 0.36) * 0.28);

    // Dark: deeper, fuller pools that glow, never bright enough to fight the text
    vec3 dc = base;
    dc = mix(dc, blue,   pool(q, vec2(-x * 0.55 + sin(t * 0.31) * 0.20, 0.05 + cos(t * 0.27) * 0.18) + lean, 0.55) * 0.85);
    dc = mix(dc, violet, pool(q, vec2(-x * 0.10 + cos(t * 0.23) * 0.30, -0.42 + sin(t * 0.35) * 0.12) + lean, 0.50) * 0.85);
    dc = mix(dc, cyan,   pool(q, vec2( x * 0.55 + sin(t * 0.19 + 2.0) * 0.22, 0.30 + cos(t * 0.29) * 0.15) + lean * 1.4, 0.48) * 0.85);
    dc = mix(dc, warm,   pool(q, vec2( x * 0.75 + cos(t * 0.21) * 0.15, -0.38 + sin(t * 0.25) * 0.15) + lean, 0.36) * 0.68);
    dc = mix(dc, deep,   pool(q, vec2(-x * 0.90 + sin(t * 0.17) * 0.12, 0.48 + cos(t * 0.33) * 0.10) + lean, 0.42) * 0.6);
    dc = mix(base, dc, 0.42);

    vec3 col = mix(lc, dc, uDark);

    // faint caustic sheen, like light through water
    float sheen = smoothstep(0.62, 0.9, fbm(q * 3.0 + t * 0.3)) * 0.08;
    col += sheen * mix(0.35, 0.6, uDark);

    col += (hash(gl_FragCoord.xy + fract(t) * 100.0) - 0.5) * 0.012;   // grain: no banding
    gl_FragColor = vec4(col, 1.0);
  }
`;

const damp = (a: number, b: number, lambda: number, dt: number) => a + (b - a) * (1 - Math.exp(-lambda * dt));

/** Resolve any CSS color (hex, rgb, color-mix…) to linear-ish RGB via a 1px canvas. */
function cssColor(ctx: CanvasRenderingContext2D, value: string, fallback: string, out: THREE.Color) {
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = fallback;
  ctx.fillStyle = value.trim() || fallback;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  out.setRGB(r / 255, g / 255, b / 255);
}

const themeIsDark = () => document.documentElement.dataset.theme === "dark";

export default function LiquidBackdrop({ vibe = "idle", dark, className = "liquid-backdrop" }: { vibe?: Vibe; dark?: boolean; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef({ vibe, dark });
  useEffect(() => {
    state.current = { vibe, dark };
  }, [vibe, dark]);

  useEffect(() => {
    const box = host.current;
    if (!box) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: false, antialias: false, powerPreference: "low-power" });
    } catch {
      return; // CSS fallback gradient stays
    }
    renderer.setPixelRatio(0.5); // soft by nature: a quarter of the pixels is plenty
    box.appendChild(renderer.domElement);

    const uniforms = {
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uStir: { value: 1 },
      uMood: { value: 0 },
      uTint: { value: new THREE.Color("#38bdf8") },
      uDark: { value: (state.current.dark ?? themeIsDark()) ? 1 : 0 },
      uBlue: { value: new THREE.Color("#1951fc") },
      uCyan: { value: new THREE.Color("#38bdf8") },
      uViolet: { value: new THREE.Color("#7c6bff") },
    };

    // brand colors: read from CSS vars now and whenever the look or theme changes
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const readBrand = () => {
      if (!probe) return;
      const cs = getComputedStyle(document.documentElement);
      cssColor(probe, cs.getPropertyValue("--accent"), "#1951fc", uniforms.uBlue.value);
      cssColor(probe, cs.getPropertyValue("--accent-2"), "#38bdf8", uniforms.uCyan.value);
      cssColor(probe, cs.getPropertyValue("--c4"), "#7c6bff", uniforms.uViolet.value);
    };
    readBrand();
    const mo = new MutationObserver(readBrand);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-theme"] });
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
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

    const pointer = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cur = { speed: 0.35, stir: 1, mood: 0, t: 7 };
    const tint = new THREE.Color();
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { vibe: v } = state.current;
      const d = state.current.dark ?? themeIsDark();
      const k = TARGET[v];
      cur.speed = damp(cur.speed, k.speed, 2, dt);
      cur.stir = damp(cur.stir, k.stir, 2, dt);
      cur.mood = damp(cur.mood, k.mood, 3, dt);
      cur.t += dt * cur.speed;
      uniforms.uTime.value = cur.t;
      uniforms.uStir.value = cur.stir;
      uniforms.uMood.value = cur.mood;
      if (k.mood > 0) uniforms.uTint.value.lerp(tint.set(k.tint), 1 - Math.exp(-6 * dt));
      uniforms.uDark.value = damp(uniforms.uDark.value, d ? 1 : 0, 6, dt);
      uniforms.uPointer.value.set(damp(uniforms.uPointer.value.x, pointer.x, 2.5, dt), damp(uniforms.uPointer.value.y, pointer.y, 2.5, dt));
      renderer.render(scene, camera);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("pointermove", onMove);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={host} className={className} aria-hidden />;
}
