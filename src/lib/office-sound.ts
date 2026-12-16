"use client";

import { useSyncExternalStore } from "react";
import type { Look } from "@/lib/assistants";

/**
 * The soft chime that plays when an assistant needs something from you.
 * Made with the browser's own audio (no file to load). The person can mute it; the choice is kept in this browser.
 */
const KEY = "cb.office.sound";
const listeners = new Set<() => void>();
let ctx: AudioContext | null = null;

const readOn = () => {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
};

export function useSoundOn(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readOn,
    () => true,
  );
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* kept only until the page closes */
  }
  listeners.forEach((l) => l());
}

/**
 * A little cartoon voice instead of a notification beep: a sawtooth "voice" shaped by two vowel filters.
 * Either a bright "heyy!" (the vowel slides from e to i while the pitch rises) or a giggle ("ja-ja-ja").
 * Made with the browser's own audio: no file to load. Silent when muted or before the browser allows sound.
 */
function voice(c: AudioContext, t0: number, p: { f0: number; f1: number; dur: number; v1: [number, number]; v2: [number, number]; gain?: number; wobble?: number }) {
  const o = c.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(p.f0, t0);
  o.frequency.exponentialRampToValueAtTime(p.f1, t0 + p.dur * 0.7);
  o.frequency.exponentialRampToValueAtTime(p.f1 * 0.92, t0 + p.dur);
  if (p.wobble) {
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.value = 9;
    lg.gain.value = p.wobble;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t0);
    lfo.stop(t0 + p.dur + 0.05);
  }
  const f1 = c.createBiquadFilter();
  const f2 = c.createBiquadFilter();
  for (const [f, [a, b], q] of [[f1, p.v1, 6], [f2, p.v2, 8]] as const) {
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(a, t0);
    f.frequency.linearRampToValueAtTime(b, t0 + p.dur * 0.8);
  }
  const g = c.createGain();
  const peak = p.gain ?? 0.5;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.04);
  g.gain.setValueAtTime(peak, t0 + p.dur * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + p.dur);
  o.connect(f1);
  o.connect(f2);
  f1.connect(g);
  f2.connect(g);
  g.connect(c.destination);
  o.start(t0);
  o.stop(t0 + p.dur + 0.05);
}

let last = 0;

/** The synthesized voice: used when there is no neural voice (or it fails). */
function playSynth() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    if (ctx.state !== "running") return;
    const t0 = ctx.currentTime + 0.02;
    const pitch = 0.9 + Math.random() * 0.35; // each assistant sounds a bit different
    last = (last + 1 + Math.floor(Math.random() * 2)) % 2;
    if (last === 0) {
      // "heyyy!": e -> i, rising
      voice(ctx, t0, { f0: 260 * pitch, f1: 430 * pitch, dur: 0.55, v1: [620, 300], v2: [1700, 2500], wobble: 6 });
    } else {
      // "ja-ja-ja": three short bursts on the vowel a
      [0, 0.17, 0.34].forEach((d, i) => voice(ctx!, t0 + d, { f0: (400 - i * 25) * pitch, f1: (330 - i * 25) * pitch, dur: 0.13, v1: [800, 800], v2: [1300, 1300], gain: 0.45 }));
    }
  } catch {
    /* no sound is better than an error */
  }
}

/* ---------- the real voice (ElevenLabs, through the server) ---------- */

/** Women's and men's voice: a woman's character speaks with the woman's voice, a man's with the man's. Until a character has a gender of its own, it is guessed from the hair. */
export type Speaker = { voiceId?: string; look?: Pick<Look, "hairStyle"> };
const FEMININE_HAIR = ["largo", "coletas", "mono"];
const genderOf = (s?: Speaker): "f" | "m" => (s?.look && FEMININE_HAIR.includes(s.look.hairStyle) ? "f" : "m");

const LINES = ["¡Heyyy!", "¡Ey, oye!"];
const clips = new Map<string, Promise<string | null>>(); // voice|text -> blob url
let voices: Promise<{ f: string | null; m: string | null } | null> | null = null;

function officeVoices() {
  voices ??= (async () => {
    try {
      const st = (await (await fetch("/api/tts")).json()) as { data?: { enabled?: boolean; provider?: string } };
      if (st.data?.provider !== "elevenlabs") return null;
      const r = await fetch("/api/tts/office-voices");
      if (!r.ok) return null;
      const j = (await r.json()) as { data?: { female?: string | null; male?: string | null } };
      return { f: j.data?.female ?? null, m: j.data?.male ?? null };
    } catch {
      return null;
    }
  })();
  return voices;
}

async function voiceFor(s?: Speaker): Promise<string | null> {
  const mine = s?.voiceId;
  if (mine && !mine.startsWith("browser:")) return mine;
  const v = await officeVoices();
  if (!v) return null;
  return genderOf(s) === "f" ? v.f : v.m;
}

function clip(voiceId: string, text: string): Promise<string | null> {
  const k = `${voiceId}|${text}`;
  let p = clips.get(k);
  if (!p) {
    p = fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, kind: "poke", tone: "divertido", voiceId }) })
      .then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null))
      .catch(() => null);
    p.then((u) => !u && clips.delete(k));
    clips.set(k, p);
  }
  return p;
}

/** Gets the voices ready (one short clip per line and voice), so the exclamation plays at once when it is needed. */
export function warmOfficeVoices(speakers: Speaker[]) {
  if (typeof window === "undefined" || !readOn()) return;
  void (async () => {
    const ids = new Set<string>();
    for (const s of speakers) {
      const v = await voiceFor(s);
      if (v) ids.add(v);
    }
    for (const id of ids) LINES.forEach((l) => void clip(id, l));
  })();
}

/** The character says something short ("¡Heyyy!") with its own voice; with no neural voice it uses the synthesized one. Silent when muted. */
export function playChime(speaker?: Speaker) {
  if (!readOn() || typeof window === "undefined") return;
  void (async () => {
    try {
      const id = await voiceFor(speaker);
      const url = id ? await Promise.race([clip(id, LINES[Math.floor(Math.random() * LINES.length)]), new Promise<null>((r) => setTimeout(() => r(null), 2500))]) : null;
      if (!url) return playSynth();
      const a = new Audio(url);
      a.volume = 0.9;
      await a.play().catch(() => playSynth());
    } catch {
      playSynth();
    }
  })();
}
