"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CompanyStatus } from "@/lib/platform";
import { useLiquidGlass } from "@/lib/liquid-glass";

/* Small building blocks shared by both consoles. Text only: no icons. */

const STATUS: Record<CompanyStatus, string> = {
  pending: "En revisión",
  approved: "Activa",
  rejected: "Rechazada",
  suspended: "Suspendida",
};

const TIP: Record<CompanyStatus, string> = {
  pending: "Pidió acceso y espera aprobación",
  approved: "Puede usar Musk con sus keys",
  rejected: "Se le negó el acceso",
  suspended: "Acceso pausado; se puede reactivar",
};

export function StatusPill({ status }: { status: CompanyStatus }) {
  return (
    <span className="pill" data-s={status} data-tip={TIP[status]} data-tip-pos="top">
      {STATUS[status]}
    </span>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
  label,
}: {
  value: T;
  onChange: (t: T) => void;
  tabs: { id: T; label: string; /** Text shown in the little counter next to the label */ badge?: string | number; /** Highlights the counter (something needs attention) */ hot?: boolean }[];
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex w-full gap-1 overflow-x-auto rounded-full border border-line bg-[var(--glass-solid)] p-1 sm:w-auto"
      onKeyDown={(e) => {
        const i = tabs.findIndex((t) => t.id === value);
        if (e.key === "ArrowRight") onChange(tabs[(i + 1) % tabs.length].id);
        if (e.key === "ArrowLeft") onChange(tabs[(i - 1 + tabs.length) % tabs.length].id);
      }}
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          className={`flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-1.5 text-sm whitespace-nowrap transition sm:flex-none ${
            value === t.id ? "liquid-chip font-medium" : "text-muted hover:text-fg"
          }`}
        >
          {t.label}
          {t.badge !== undefined && t.badge !== "" && (
            <span
              className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                t.hot ? "bg-[var(--accent)] text-white" : value === t.id ? "bg-white/25 text-white" : "bg-[color-mix(in_oklab,var(--fg)_12%,transparent)] text-muted"
              }`}
            >
              {t.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (p: { id: string; describedBy?: string }) => React.ReactNode;
}) {
  const id = useId();
  const hintId = hint || error ? `${id}-h` : undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children({ id, describedBy: hintId })}
      {(error || hint) && (
        <p id={hintId} className={`mt-1.5 text-[13px] ${error ? "text-danger" : "text-subtle"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-start justify-between gap-4 rounded-2xl border border-line bg-[var(--glass-solid)] px-4 py-3 text-left transition hover:bg-[var(--glass-strong)]"
    >
      <span>
        <span className="block text-[15px] font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] text-muted">{hint}</span>}
      </span>
      <span className="switch mt-0.5" data-on={checked} aria-hidden>
        <span />
      </span>
    </button>
  );
}

/** One-shot secret: shown once, with copy. */
export function SecretBanner({ secret, label, onDone, title, hint }: { secret: string; label: string; onDone: () => void; title?: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  return (
    <div ref={ref} className="glass rise rounded-3xl p-5" role="status">
      <p className="text-[15px] font-semibold">{title ?? <>Key &ldquo;{label}&rdquo; creada</>}</p>
      <p className="mt-1 text-sm text-muted">{hint ?? "Cópiala ahora. Por seguridad no se vuelve a mostrar."}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <code className="secret min-w-0 flex-1 rounded-xl border border-line bg-[var(--glass-solid)] px-3.5 py-2.5 text-[13.5px] break-all">{secret}</code>
        <button
          type="button"
          className="cbtn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(secret);
              setCopied(true);
            } catch {}
          }}
        >
          {copied ? "Copiada" : "Copiar"}
        </button>
      </div>
      <button type="button" className="cbtn cbtn--primary glass-pill mt-4" onClick={onDone}>
        Ya la guardé
      </button>
    </div>
  );
}

export const fmtDate = (t: number) => new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric" }).format(t);
export const fmtShort = (t: number) => new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" }).format(t).replace(".", "");
export const fmtAgo = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "ahora";
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d < 30 ? `hace ${d} d` : fmtDate(t);
};
export const fmtNum = (n: number) => new Intl.NumberFormat("es-CO").format(n);

/**
 * Side sheet: the detail of something opens over the list instead of navigating away.
 * Escape, the close button or a tap outside closes it; focus moves in and back.
 */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLiquidGlass(ref, { bezel: 24, depth: 30, extra: "blur(26px) saturate(1.8)" });
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      back?.focus?.();
    };
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <div className="sheet-scrim" onClick={onClose} aria-hidden />
      <aside ref={ref} className="sheet glass" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </aside>
    </>,
    document.body,
  );
}
