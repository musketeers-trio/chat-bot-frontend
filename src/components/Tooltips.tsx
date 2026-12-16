"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * One tooltip for the whole app. Any element with data-tip="…" gets it on hover or keyboard focus
 * (optional data-tip-pos = top | bottom | left | right, data-tip-align = end).
 *
 * It is drawn in a portal on <body> with position: fixed, so it can never be clipped by an
 * overflow: hidden container or buried under a sibling's stacking context (glass slabs,
 * backdrop-filter, animated sections). The old CSS-only ::after version lost to those in production.
 */

type Tip = { text: string; rect: DOMRect; pos: string; align: string };

const GAP = 10;
const EDGE = 8;

function host(el: EventTarget | null): HTMLElement | null {
  return el instanceof Element ? el.closest<HTMLElement>("[data-tip]") : null;
}

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const current = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const canHover = window.matchMedia("(hover: hover)");
    const hide = () => {
      window.clearTimeout(timer.current);
      current.current = null;
      setTip(null);
    };
    const show = (el: HTMLElement, delay: number) => {
      const text = el.dataset.tip;
      if (!text) return;
      current.current = el;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (current.current !== el || !el.isConnected) return;
        setTip({ text, rect: el.getBoundingClientRect(), pos: el.dataset.tipPos ?? "bottom", align: el.dataset.tipAlign ?? "" });
      }, delay);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !canHover.matches) return;
      const el = host(e.target);
      if (el && el !== current.current) show(el, 250);
      else if (!el) hide();
    };
    const out = (e: PointerEvent) => {
      const el = host(e.target);
      if (el && el === current.current && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) hide();
    };
    const focus = (e: FocusEvent) => {
      const el = host(e.target);
      if (el && e.target instanceof Element && e.target.matches(":focus-visible")) show(el, 0);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      hide();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, []);

  // Place it once we know its size; flip to the other side and stay inside the screen.
  useLayoutEffect(() => {
    const b = box.current;
    if (!tip || !b) return;
    const { rect: r, pos, align } = tip;
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    let p = pos;
    if (p === "bottom" && r.bottom + GAP + h > vh - EDGE && r.top - GAP - h > EDGE) p = "top";
    else if (p === "top" && r.top - GAP - h < EDGE && r.bottom + GAP + h < vh - EDGE) p = "bottom";
    else if (p === "right" && r.right + GAP + w > vw - EDGE && r.left - GAP - w > EDGE) p = "left";
    else if (p === "left" && r.left - GAP - w < EDGE && r.right + GAP + w < vw - EDGE) p = "right";
    let x: number;
    let y: number;
    if (p === "left" || p === "right") {
      x = p === "right" ? r.right + GAP : r.left - GAP - w;
      y = r.top + r.height / 2 - h / 2;
    } else {
      x = align === "end" ? r.right - w : r.left + r.width / 2 - w / 2;
      y = p === "top" ? r.top - GAP - h : r.bottom + GAP;
    }
    x = Math.min(Math.max(x, EDGE), Math.max(EDGE, vw - w - EDGE));
    y = Math.min(Math.max(y, EDGE), Math.max(EDGE, vh - h - EDGE));
    b.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    // The arrow points at the middle of what the tip is about.
    b.dataset.pos = p;
    b.style.setProperty("--ax", `${Math.round(Math.min(Math.max(r.left + r.width / 2 - x, 14), w - 14))}px`);
    b.style.setProperty("--ay", `${Math.round(Math.min(Math.max(r.top + r.height / 2 - y, 12), h - 12))}px`);
    b.style.visibility = "visible";
  }, [tip]);

  if (!tip) return null;
  // "Title|what it does": the first line stands out, the second is the quiet explanation.
  const [title, hint] = tip.text.split("|");
  return createPortal(
    <div ref={box} role="tooltip" className="tip-pop" style={{ visibility: "hidden" }}>
      <div className="tip-pop__in">
        <i aria-hidden />
        <span>
          <b>{title}</b>
          {hint && <small>{hint}</small>}
        </span>
      </div>
    </div>,
    document.body,
  );
}
