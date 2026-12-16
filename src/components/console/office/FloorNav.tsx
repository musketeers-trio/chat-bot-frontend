"use client";

import { useEffect, useRef, useState } from "react";
import type { OfficeConfig } from "@/lib/assistants";
import type { View } from "./layout";

/**
 * Which floor you are looking at. With a few floors it is a row of tabs; with many it is a stepper
 * (‹ Piso 7 ›) and a list you can scroll, so ten floors never become ten tabs.
 */
export function FloorNav({ cfg, counts, waiting, view, onPick }: { cfg: OfficeConfig; counts: number[]; waiting: number[]; view: View; onPick: (v: View) => void }) {
  const n = cfg.floors.length;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pill = "rounded-full px-3.5 py-1 text-sm transition aria-checked:bg-[var(--fg)] aria-checked:font-medium aria-checked:text-[var(--bg)] aria-checked:shadow";
  const focus = Math.min(view.focus, n - 1);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (n === 1) return null;
  const dot = (i: number) => waiting[i] > 0 && <span className="ml-1.5 inline-block size-2 rounded-full bg-[#ef4444]" aria-label={`${waiting[i]} avisos`} />;

  if (n <= 4)
    return (
      <div role="radiogroup" aria-label="Piso que ves" className="flex flex-wrap gap-1 rounded-full border border-line bg-[var(--glass-solid)] p-1">
        {cfg.floors.map((f, i) => (
          <button key={i} type="button" role="radio" aria-checked={view.mode === "solo" && focus === i} onClick={() => onPick({ mode: "solo", focus: i })} className={pill} aria-label={`${f.name}, ${counts[i]} asistentes`}>
            {f.name}
            <span className="ml-1.5 text-[12px] opacity-70">{counts[i]}</span>
            {dot(i)}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={view.mode === "all"} onClick={() => onPick({ mode: "all", focus })} className={pill}>
          Toda la empresa
        </button>
      </div>
    );

  return (
    <div ref={box} className="relative flex items-center gap-1 rounded-full border border-line bg-[var(--glass-solid)] p-1">
      <button type="button" className="grid size-8 place-items-center rounded-full hover:bg-[var(--glass-strong)] disabled:opacity-40" aria-label="Piso de abajo" disabled={focus <= 0} onClick={() => onPick({ mode: "solo", focus: focus - 1 })}>
        ‹
      </button>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="min-w-[9rem] rounded-full bg-[var(--fg)] px-3.5 py-1 text-sm font-medium text-[var(--bg)]">
        {view.mode === "all" ? "Toda la empresa" : cfg.floors[focus].name}
        <span className="ml-1.5 text-[12px] opacity-70">{view.mode === "all" ? n : counts[focus]}</span> ▾
      </button>
      <button type="button" className="grid size-8 place-items-center rounded-full hover:bg-[var(--glass-strong)] disabled:opacity-40" aria-label="Piso de arriba" disabled={focus >= n - 1} onClick={() => onPick({ mode: "solo", focus: focus + 1 })}>
        ›
      </button>
      {open && (
        <ul role="listbox" aria-label="Pisos" className="absolute left-0 top-full z-30 mt-2 max-h-72 w-64 overflow-y-auto rounded-2xl border border-line bg-[var(--bg,#fff)] p-1.5 shadow-xl">
          <li role="option" aria-selected={view.mode === "all"}>
            <button type="button" className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--glass-strong)] aria-selected:font-medium" onClick={() => (onPick({ mode: "all", focus }), setOpen(false))}>
              Toda la empresa <span className="text-[12px] text-subtle">{counts.reduce((a, b) => a + b, 0)}</span>
            </button>
          </li>
          {[...cfg.floors].map((f, i) => i).reverse().map((i) => (
            <li key={i} role="option" aria-selected={view.mode === "solo" && focus === i}>
              <button type="button" className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--glass-strong)]" style={view.mode === "solo" && focus === i ? { background: "var(--glass-strong)", fontWeight: 600 } : undefined} onClick={() => (onPick({ mode: "solo", focus: i }), setOpen(false))}>
                <span className="truncate">{cfg.floors[i].name}</span>
                <span className="flex shrink-0 items-center gap-2 text-[12px] text-subtle">
                  {waiting[i] > 0 && <b className="rounded-full bg-[#ef4444] px-1.5 text-white">{waiting[i]}</b>}
                  {counts[i]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
