"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconX } from "../../icons";

const FOCUSABLE = 'button:not(:disabled), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** A dialog: closes with Esc or a click outside, keeps Tab inside, and gives focus back to what opened it. */
export function Modal({ title, subtitle, onClose, children, wide = false, labelId, icon, side = false, action }: { action?: ReactNode; side?: boolean; icon?: ReactNode; title: string; subtitle?: string; onClose: () => void; children: ReactNode; wide?: boolean; labelId: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("textarea, input, button")?.focus();
    return () => before?.focus?.();
  }, []);
  return createPortal(
    <div
      className={side ? "fixed inset-0 z-[60] flex justify-end bg-black/25" : "fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4 backdrop-blur-sm"}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key === "Escape") return onClose();
        if (e.key !== "Tab" || !box.current) return;
        const els = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
    >
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={labelId} className={side ? "glass panel mside h-full w-full max-w-[460px] overflow-x-hidden overflow-y-auto !rounded-r-none" : `glass panel max-h-[92vh] w-full overflow-x-hidden overflow-y-auto ${wide ? "max-w-3xl" : "max-w-xl"}`}>
        <header className="flex items-start gap-3">
          {icon}
          <div className="min-w-0 flex-1">
            <h2 id={labelId} className="text-xl font-semibold tracking-tight">
              {title}
            </h2>
            {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
          </div>
          {action}
          <button type="button" onClick={onClose} className="tool" aria-label="Cerrar" data-tip="Cerrar" data-tip-pos="left">
            <IconX size={18} />
          </button>
        </header>
        <div className="mt-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
