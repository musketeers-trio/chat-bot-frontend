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


/** The synthesized voice: used when there is no neural voice (or it fails). */
function playSynth(say: Say = "hey", g: "f" | "m" = "m") {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    if (ctx.state !== "running") return;
    const t0 = ctx.currentTime + 0.02;
    const pitch = (g === "f" ? 1.3 : 0.85) + Math.random() * 0.2; // a woman's voice is higher; each assistant sounds a bit different
    if (say === "done") {
      // "listo": a short, falling a -> o
      voice(ctx, t0, { f0: 400 * pitch, f1: 280 * pitch, dur: 0.38, v1: [800, 500], v2: [1300, 900] });
    } else {
      // "hey": e -> i, rising
      voice(ctx, t0, { f0: 260 * pitch, f1: 400 * pitch, dur: 0.4, v1: [620, 300], v2: [1700, 2500] });
    }
  } catch {
    /* no sound is better than an error */
  }
}

/* ---------- the real voice (ElevenLabs, through the server) ---------- */

/** Women's and men's voice: a woman's character speaks with the woman's voice, a man's with the man's. Until a character has a gender of its own, it is guessed from the hair. */
export type Speaker = { voiceId?: string; name?: string; look?: Pick<Look, "hairStyle"> };
const FEMININE_HAIR = ["largo", "coletas", "mono"];
/** Spanish names ending in "a" are women's, bar a few men's. Only used when the character has no gender of its own. */
const MALE_A = ["luca", "borja", "joshua", "bautista", "elias", "matias", "tobias", "josua"];
const womanName = (n?: string) => {
  const w = (n ?? "").trim().split(/\s+/)[0]?.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") ?? "";
  return w.length > 2 && w.endsWith("a") && !MALE_A.includes(w);
};
const genderOf = (s?: Speaker): "f" | "m" => (s?.voiceId === "gender:f" ? "f" : s?.voiceId === "gender:m" ? "m" : womanName(s?.name) || (s?.look && FEMININE_HAIR.includes(s.look.hairStyle)) ? "f" : "m");

const LINES = { hey: ["¡Hey!"], done: ["¡Terminé!"] } as const;
export type Say = keyof typeof LINES;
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
  if (mine && !mine.startsWith("browser:") && !mine.startsWith("gender:")) return mine;
  const v = await officeVoices();
  if (!v) return null;
  return genderOf(s) === "f" ? v.f : v.m;
}

function clip(voiceId: string, text: string, gender: "f" | "m"): Promise<string | null> {
  const k = `${voiceId}|${gender}|${text}`;
  let p = clips.get(k);
  if (!p) {
    p = fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, kind: "poke", tone: "divertido", voiceId, gender }) })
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
    const ids = new Map<string, "f" | "m">();
    for (const s of speakers) {
      const v = await voiceFor(s);
      if (v) ids.set(`${v}|${genderOf(s)}`, genderOf(s));
    }
    for (const [k, g] of ids) [...LINES.hey, ...LINES.done].forEach((l) => void clip(k.split("|")[0], l, g));
  })();
}

/** The character says something short ("¡Heyyy!") with its own voice; with no neural voice it uses the synthesized one. Silent when muted. */
export function playChime(speaker?: Speaker, say: Say = "hey") {
  if (!readOn() || typeof window === "undefined") return;
  void (async () => {
    try {
      const id = await voiceFor(speaker);
      const url = id ? await Promise.race([clip(id, LINES[say][0], genderOf(speaker)), new Promise<null>((r) => setTimeout(() => r(null), 2500))]) : null;
      if (!url) return playSynth(say, genderOf(speaker));
      const a = new Audio(url);
      a.volume = 0.9;
      await a.play().catch(() => playSynth(say, genderOf(speaker)));
    } catch {
      playSynth(say, genderOf(speaker));
    }
  })();
}
