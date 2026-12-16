"use client";

import { useEffect, useRef } from "react";

/* Same minimal Web Speech typings as speech.ts */
type Result = { 0: { transcript: string } };
type Rec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<Result> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  abort(): void;
};

const GREET = "(hola|hey|oye|ey|ola)[,!\\s]+";
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "Hola <name>". Recognizers spell "Maker" many ways: maker, meiker, mayker, make… */
export function wakePattern(name: string) {
  const n = name.trim().toLowerCase();
  const variants = n === "maker" ? "ma+i?k[ae]r|me[iy]k[ae]r|ma[iy]k[ae]r|make|maker|meker|mecker" : n === "musk" ? "m[uoa]s+k?|m[uoa]sc|mask|mosk|musk|mus|moss" : esc(n);
  return new RegExp(`\\b${GREET}(${variants})\\b`, "i");
}

/**
 * Listens in the background for "Hola Maker" while `active`. Restarts itself
 * when the browser ends the session (Chrome stops after silence).
 */
export function useWakeWord(active: boolean, name: string, onWake: () => void) {
  const onWakeRef = useRef(onWake);
  useEffect(() => {
    onWakeRef.current = onWake;
  });

  useEffect(() => {
    if (!active) return;
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const WAKE = wakePattern(name);

    let stopped = false;
    let rec: Rec | null = null;
    let restart: ReturnType<typeof setTimeout>;

    const start = () => {
      if (stopped) return;
      rec = new Ctor();
      rec.lang = "es-ES";
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (WAKE.test(e.results[i][0].transcript)) {
            stopped = true;
            rec?.abort();
            onWakeRef.current();
            return;
          }
        }
      };
      rec.onerror = (e) => {
        // permission denied: give up quietly; anything else: retry
        if (e.error === "not-allowed" || e.error === "service-not-allowed") stopped = true;
      };
      rec.onend = () => {
        if (!stopped) restart = setTimeout(start, 400);
      };
      try {
        rec.start();
      } catch {
        restart = setTimeout(start, 1000);
      }
    };
    start();

    return () => {
      stopped = true;
      clearTimeout(restart);
      rec?.abort();
    };
  }, [active, name]);
}
