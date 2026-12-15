"use client";

import { startTalkingEnvelope, voiceLevel } from "./voice-level";
import { getSettings } from "./settings";
import { useSyncExternalStore } from "react";

/* Minimal typings for the Web Speech API (not in lib.dom for all browsers). */
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

const LANG = "es-ES";

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noSub = () => () => {};
const NONE = { listen: false, speak: false };
let support: { listen: boolean; speak: boolean } | null = null;

/**
 * Speech capabilities, hydration-safe: the server (and the first client
 * render) report "unsupported", then the real value arrives.
 */
export function useSpeechSupport() {
  return useSyncExternalStore(
    noSub,
    () => (support ??= speechSupport()),
    () => NONE,
  );
}

export const speechSupport = () => ({
  listen: !!getRecognitionCtor(),
  speak: typeof window !== "undefined" && "speechSynthesis" in window,
});

/**
 * Listens once: streams interim text, resolves with the final transcript.
 * Also opens the mic to feed the real voice level to the character.
 */
export function listen(handlers: { onInterim: (text: string) => void }) {
  const Ctor = getRecognitionCtor();
  let rec: Recognition | null = null;
  let stopMeter = () => {};
  let ended = false;
  let finalText = "";

  const promise = new Promise<string>((resolve, reject) => {
    if (!Ctor) return reject(new Error("unsupported"));
    rec = new Ctor();
    rec.lang = LANG;
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      handlers.onInterim((finalText + interim).trim());
    };
    rec.onerror = (e) => {
      ended = true;
      stopMeter();
      if (e.error === "no-speech" || e.error === "aborted") resolve("");
      else reject(new Error(e.error));
    };
    rec.onend = () => {
      ended = true;
      stopMeter();
      resolve(finalText.trim());
    };
    rec.start();
    meterMic().then((stop) => {
      // recognition may already be over by the time the mic opens
      if (ended) stop();
      else stopMeter = stop;
    });
  });

  return {
    promise,
    stop: () => rec?.stop(),
    abort: () => {
      ended = true;
      stopMeter();
      rec?.abort();
    },
  };
}

/** Real mic amplitude → voiceLevel, so the character's waves react to the user. */
async function meterMic(): Promise<() => void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    let raf = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      voiceLevel.set(Math.sqrt(sum / buf.length) * 4);
      raf = requestAnimationFrame(tick);
    };
    tick();
    let closed = false;
    return () => {
      // onerror and onend can both call this: close only once
      if (closed) return;
      closed = true;
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
      if (ctx.state !== "closed") ctx.close().catch(() => {});
      voiceLevel.set(0);
    };
  } catch {
    return () => {};
  }
}

const FILLERS = ["Mmm…", "Eeh…", "A ver…", "Mmm, déjame pensar…", "Ehm… buena pregunta.", "Ajá… mmm…"];

export type SpeakHandle = {
  /** Resolves when the voice actually starts (audio loaded) */
  started: Promise<void>;
  /** Resolves when speech ends or is cancelled */
  promise: Promise<void>;
  cancel: () => void;
};

type SpeakOptions = {
  kind?: "reply" | "filler" | "poke";
  /** 0..1 of the speech elapsed, to reveal text in sync with the voice */
  onProgress?: (fraction: number) => void;
};

/* ---------- Neural voice (server /api/tts) ---------- */

let neural: boolean | null = null; // null = not checked yet
const fillerCache = new Map<string, string>(); // `${voice}|${tone}|${text}` → blob URL
const voiceKey = () => {
  const s = getSettings();
  return `${s.voiceId}|${s.tone}`;
};
/** Browser voice chosen in settings ("browser:<name>"), if any */
const browserPick = () => {
  const id = getSettings().voiceId;
  return id.startsWith("browser:") ? id.slice(8) : null;
};
let audioCtx: AudioContext | null = null;

async function neuralEnabled() {
  if (browserPick()) return false; // user prefers a browser voice
  if (neural !== null) return neural;
  try {
    const r = await fetch("/api/tts");
    const j = (await r.json()) as { data?: { enabled?: boolean } };
    neural = !!j.data?.enabled;
  } catch {
    neural = false;
  }
  return neural;
}

async function fetchVoice(text: string, kind: "reply" | "filler" | "poke", signal?: AbortSignal) {
  const r = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, kind, tone: getSettings().tone, voiceId: getSettings().voiceId || undefined }),
    signal,
  });
  if (!r.ok) throw new Error(`tts ${r.status}`);
  return URL.createObjectURL(await r.blob());
}

/** Pre-generates short clips (pokes) for the current voice and tone. */
export async function warmUpClips(lines: string[], kind: "poke") {
  if (!(await neuralEnabled())) return;
  const key = voiceKey();
  await Promise.all(
    lines
      .filter((l) => !fillerCache.has(`${key}|${l}`))
      .map((l) =>
        fetchVoice(l, kind)
          .then((url) => fillerCache.set(`${key}|${l}`, url))
          .catch(() => {}),
      ),
  );
}

/** Forget cached thinking sounds (after a voice/tone change) and re-check the provider. */
export function resetVoiceCache() {
  fillerCache.forEach((url) => URL.revokeObjectURL(url));
  fillerCache.clear();
  neural = null;
}

/** Pre-generates the thinking sounds once, so they play instantly later. */
export async function warmUpVoice() {
  if (!(await neuralEnabled())) return;
  const key = voiceKey();
  await Promise.all(
    FILLERS.filter((f) => !fillerCache.has(`${key}|${f}`)).map((f) =>
      fetchVoice(f, "filler")
        .then((url) => fillerCache.set(`${key}|${f}`, url))
        .catch(() => {}),
    ),
  );
}

/**
 * Plays an audio URL and drives the mouth from its real loudness
 * (AnalyserNode RMS, ~60 fps), so lips and sound stay in sync.
 */
function playMeasured(url: string, opts: SpeakOptions, revoke: boolean): SpeakHandle {
  const audio = new Audio(url);
  let raf = 0;
  let resolveStart!: () => void;
  const started = new Promise<void>((r) => (resolveStart = r));
  let finish!: () => void;
  const promise = new Promise<void>((r) => (finish = r));
  let ended = false;

  const stop = () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(raf);
    voiceLevel.set(0);
    opts.onProgress?.(1);
    if (revoke) URL.revokeObjectURL(url);
    resolveStart();
    finish();
  };

  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const src = audioCtx.createMediaElementSource(audio);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.3; // light smoothing: steady but closes on pauses
    src.connect(analyser);
    analyser.connect(audioCtx.destination);
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const hz = audioCtx.sampleRate / analyser.fftSize;
    const lo = Math.floor(300 / hz); // speech band only: ignores rumble and hiss
    const hi = Math.ceil(3400 / hz);
    // The analyser hears samples before the speakers play them (much more
    // with Bluetooth): hold each value back by the output latency so the
    // mouth moves with what you actually hear.
    const ctx = audioCtx;
    const delayMs = () => ((ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * 1000;
    const queue: { t: number; v: number }[] = [];
    let shape = 0.5;
    const tick = () => {
      analyser.getByteFrequencyData(bins);
      let sum = 0;
      for (let i = lo; i <= hi; i++) sum += bins[i];
      const energy = sum / (hi - lo + 1) / 255;
      // where the energy sits in the speech band tells the vowel: low = round (o, u), high = wide (e, i)
      let weighted = 0;
      for (let i = lo; i <= hi; i++) weighted += bins[i] * i * hz;
      if (sum > 0) {
        const centroid = weighted / sum;
        shape += ((Math.min(1, Math.max(0, (centroid - 600) / 1500))) - shape) * 0.25;
        voiceLevel.setShape(shape);
      }
      // gate + gentle curve: pauses close the mouth, syllables open it
      const v = Math.min(1, Math.max(0, (energy - 0.12) * 1.7));
      const now = performance.now();
      queue.push({ t: now, v });
      const due = now - delayMs();
      let out = queue[0].v;
      while (queue.length > 1 && queue[1].t <= due) queue.shift();
      if (queue[0].t <= due) out = queue[0].v;
      voiceLevel.set(out);
      if (audio.duration) opts.onProgress?.(Math.min(1, audio.currentTime / audio.duration));
      raf = requestAnimationFrame(tick);
    };
    audio.addEventListener("playing", () => {
      resolveStart();
      tick();
    });
  } catch {
    audio.addEventListener("playing", resolveStart);
  }

  audio.addEventListener("ended", stop);
  audio.addEventListener("error", stop);
  audio.play().catch(stop);

  return {
    started,
    promise,
    cancel: () => {
      audio.pause();
      stop();
    },
  };
}

/* ---------- Browser voice (fallback) ---------- */

/**
 * Best-sounding Spanish voice the browser offers. Neural voices (Edge
 * "Natural"/"Online", Safari "Premium"/"Enhanced", Chrome "Google") sound far
 * less robotic than the OS defaults. Latin American accents first.
 */
function rankedBrowserVoices() {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("es"));
  const score = (v: SpeechSynthesisVoice) => {
    let n = 0;
    if (/natural|online|neural/i.test(v.name)) n += 100;
    if (/premium|enhanced|mejorad/i.test(v.name)) n += 80;
    if (/google/i.test(v.name)) n += 60;
    if (/paulina|m[oó]nica|dalia|salome|elvira|helena/i.test(v.name)) n += 20;
    if (/-(mx|us|co|419|ar|cl)/i.test(v.lang)) n += 10;
    if (/compact|espeak/i.test(v.name)) n -= 50;
    return n;
  };
  return voices.sort((a, b) => score(b) - score(a));
}

function pickVoice() {
  const ranked = rankedBrowserVoices();
  const chosen = browserPick();
  return (chosen && ranked.find((v) => v.name === chosen)) || ranked[0] || null;
}

function speakBrowser(text: string, opts: SpeakOptions): SpeakHandle {
  const env = startTalkingEnvelope();
  let resolveStart!: () => void;
  const started = new Promise<void>((r) => (resolveStart = r));
  let finish!: () => void;
  const promise = new Promise<void>((r) => (finish = r));
  let gotBoundary = false;
  let syllables: ReturnType<typeof setInterval> | undefined;
  const t0 = { v: 0 };
  const filler = opts.kind === "filler";
  const toneRate = { cercano: 1, profesional: 1, divertido: 1.08, calmado: 0.9 }[getSettings().tone];
  const rate = filler ? 0.85 : toneRate;
  const estimate = 600 + (text.length * 62) / rate; // ms, rough Spanish pace

  const done = () => {
    clearTimeout(guard);
    clearInterval(syllables);
    env.stop();
    opts.onProgress?.(1);
    resolveStart();
    finish();
  };
  const guard = setTimeout(done, estimate + 2500);

  if (!("speechSynthesis" in window)) {
    done();
    return { started, promise, cancel: done };
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voice = pickVoice();
  u.lang = voice?.lang ?? LANG;
  if (voice) u.voice = voice;
  u.rate = rate;
  u.pitch = filler ? 0.95 : getSettings().tone === "divertido" ? 1.12 : 1;
  u.onstart = () => {
    t0.v = performance.now();
    resolveStart();
    // Many voices (e.g. Chrome's Google voices) never fire word boundaries:
    // fall back to a syllable-rate pulse so the mouth keeps moving.
    syllables = setInterval(() => {
      if (!gotBoundary) env.pulse();
      opts.onProgress?.(Math.min(0.98, (performance.now() - t0.v) / estimate));
    }, 190);
  };
  u.onboundary = (e) => {
    gotBoundary = true;
    env.pulse();
    if (e.charIndex) opts.onProgress?.(Math.min(1, e.charIndex / text.length));
  };
  u.onend = u.onerror = done;
  speechSynthesis.speak(u);
  return {
    started,
    promise,
    cancel: () => {
      speechSynthesis.cancel();
      done();
    },
  };
}

/* ---------- Public API ---------- */

/**
 * Speaks text with the most human voice available: the neural voice when the
 * server has it configured, otherwise the browser's. The mouth and the
 * optional progress callback follow the actual speech.
 */
export function speak(raw: string, opts: SpeakOptions = {}): SpeakHandle {
  // emojis are for the eyes, not the ears
  const text = raw.replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").trim();
  let inner: SpeakHandle | null = null;
  let cancelled = false;
  const ctrl = new AbortController();

  let resolveStart!: () => void;
  const started = new Promise<void>((r) => (resolveStart = r));

  const promise = (async () => {
    const kind = opts.kind ?? "reply";
    if (await neuralEnabled()) {
      try {
        const cached = kind !== "reply" ? fillerCache.get(`${voiceKey()}|${text}`) : undefined;
        const url = cached ?? (await fetchVoice(text, kind, ctrl.signal));
        if (cancelled) return;
        inner = playMeasured(url, opts, !cached);
      } catch {
        if (cancelled) return;
        inner = speakBrowser(text, opts);
      }
    } else {
      if (cancelled) return;
      inner = speakBrowser(text, opts);
    }
    inner.started.then(resolveStart);
    await inner.promise;
  })().finally(resolveStart);

  return {
    started,
    promise,
    cancel: () => {
      cancelled = true;
      ctrl.abort();
      inner?.cancel();
      resolveStart();
    },
  };
}

/** A human-like thinking sound ("mmm", "eeh, a ver…") while the answer arrives. */
export function sayFiller() {
  const key = voiceKey();
  const ready = FILLERS.filter((f) => fillerCache.has(`${key}|${f}`));
  const pool = ready.length ? ready : FILLERS;
  return speak(pool[Math.floor(Math.random() * pool.length)], { kind: "filler" });
}

/** Spanish voices the browser offers, best first (for the voice picker). */
export function browserVoices() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return rankedBrowserVoices().map((v) => ({ id: `browser:${v.name}`, name: v.name, description: v.lang }));
}
