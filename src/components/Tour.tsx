"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getSettings, updateSettings, useSettings, useSettingsLoaded } from "@/lib/settings";
import { BotAvatar } from "./character/Character";

/**
 * First-run walkthrough: blurs the app, cuts a hole around one element at a time
 * and explains it in a small card. Shown once per screen and account; the help
 * button (startTour) replays it.
 */

export type TourStep = {
  /** CSS selectors tried in order; the first one visible on screen is highlighted. None = centered card. */
  target?: string[];
  title: string;
  body: string;
};

const EVENT = "cb-tour-start";
export const startTour = () => window.dispatchEvent(new Event(EVENT));
/** Which tours the person already saw is part of their saved settings. */
const seenKey = (id: string) => `tour.${id}`;

type Box = { x: number; y: number; w: number; h: number; r: number };
const PAD = 8;
const GAP = 14;

function visible(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth;
}
function find(step: TourStep) {
  for (const sel of step.target ?? []) {
    const el = Array.from(document.querySelectorAll(sel)).find(visible);
    if (el) return el;
  }
  return null;
}
function roundRect({ x, y, w, h, r }: Box) {
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

export function Tour({ id, steps, delay = 900 }: { id: string; steps: TourStep[]; delay?: number }) {
  const [i, setI] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [view, setView] = useState({ w: 0, h: 0, cw: 340, ch: 220 });
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);

  const settingsRead = useSettingsLoaded();
  const seen = useSettings()[0].prefs[seenKey(id)] === true;

  // first visit: open by itself (once the saved settings say it was not seen); any time: the help button replays it
  useEffect(() => {
    let t: number | undefined;
    if (settingsRead && !seen) t = window.setTimeout(() => setI(0), delay);
    return () => window.clearTimeout(t);
  }, [settingsRead, seen, delay]);

  useEffect(() => {
    const replay = () => setI(0);
    window.addEventListener(EVENT, replay);
    return () => window.removeEventListener(EVENT, replay);
  }, []);

  const close = useCallback(() => {
    setI(null);
    setBox(null);
    updateSettings({ prefs: { ...getSettings().prefs, [seenKey(id)]: true } });
  }, [id]);
  const last = steps.length - 1;
  const next = useCallback(() => setI((n) => (n === null ? n : n >= last ? (close(), null) : n + 1)), [last, close]);
  const prev = useCallback(() => setI((n) => (n === null || n === 0 ? n : n - 1)), []);

  // follow the highlighted element (it can scroll, animate or reflow)
  useEffect(() => {
    if (i === null) return;
    const el = find(steps[i]);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    let raf = 0;
    const tick = () => {
      const target = find(steps[i]);
      let b: Box | null = null;
      if (target) {
        const r = target.getBoundingClientRect();
        const br = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 14;
        const w = r.width + PAD * 2;
        const h = r.height + PAD * 2;
        b = { x: r.left - PAD, y: r.top - PAD, w, h, r: Math.min(br + PAD, h / 2, w / 2) };
      }
      const c = cardRef.current;
      const v = { w: window.innerWidth, h: window.innerHeight, cw: c?.offsetWidth ?? 340, ch: c?.offsetHeight ?? 220 };
      setBox((old) => (old && b && Math.abs(old.x - b.x) + Math.abs(old.y - b.y) + Math.abs(old.w - b.w) + Math.abs(old.h - b.h) < 0.5 ? old : b));
      setView((old) => (old.w === v.w && old.h === v.h && old.cw === v.cw && old.ch === v.ch ? old : v));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    primaryRef.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(raf);
  }, [i, steps]);

  useEffect(() => {
    if (i === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, close, next, prev]);

  if (i === null) return null;
  const step = steps[i];

  // card: below the element if it fits, else above, else centered
  let top = (view.h - view.ch) / 2;
  let left = (view.w - view.cw) / 2;
  if (box) {
    if (box.y + box.h + GAP + view.ch <= view.h - 12) top = box.y + box.h + GAP;
    else if (box.y - GAP - view.ch >= 12) top = box.y - GAP - view.ch;
    left = Math.min(Math.max(box.x + box.w / 2 - view.cw / 2, 12), view.w - view.cw - 12);
  }

  const hole = box ? `path(evenodd, "M0 0H${view.w}V${view.h}H0Z ${roundRect(box)}")` : undefined;

  return createPortal(
    <div className="tour" role="presentation">
      <div className="tour__veil" style={{ clipPath: hole }} aria-hidden />
      {box && <div className="tour__ring" style={{ left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: box.r }} aria-hidden />}
      <div ref={cardRef} className="tour__card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body" style={{ top, left }}>
        <div key={i} className="tour__content">
          <div className="flex items-center gap-2.5">
            {i === 0 && <BotAvatar size={30} />}
            <p className="tour__step">{i === 0 ? "Recorrido rápido" : `Paso ${i} de ${last}`}</p>
            <div className="tour__dots ml-auto" aria-hidden>
              {steps.map((_, n) => (
                <i key={n} data-on={n === i} />
              ))}
            </div>
          </div>
          <h2 id="tour-title" className="tour__title">
            {step.title}
          </h2>
          <p id="tour-body" className="tour__body">
            {step.body}
          </p>
        </div>
        <div className="tour__foot">
          <div className="flex min-w-0 flex-wrap justify-end gap-1.5">
            {i === 0 ? (
              <button className="tour__ghost" onClick={close}>
                Ahora no
              </button>
            ) : (
              <>
                <button className="tour__ghost" onClick={close}>
                  Saltar
                </button>
                <button className="tour__ghost" onClick={prev}>
                  Atrás
                </button>
              </>
            )}
            <button ref={primaryRef} className="tour__primary" onClick={next}>
              {i === 0 ? "Empezar" : i === last ? "¡Listo!" : "Siguiente"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
