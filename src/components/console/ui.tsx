"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CompanyStatus } from "@/lib/platform";
import { useLiquidGlass } from "@/lib/liquid-glass";
import { IconTrash } from "@/components/icons";

/* Small building blocks shared by both consoles. Text only: no icons. */

const STATUS: Record<CompanyStatus, string> = {
  pending: "En revisión",
  approved: "Activa",
  rejected: "Rechazada",
  suspended: "Suspendida",
};

const TIP: Record<CompanyStatus, string> = {
  pending: "Pidió acceso y espera aprobación",
  approved: "Puede usar Maker con sus keys",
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

/** One-shot secret: a dialog in the middle of the screen. It only closes with the button, so a stray click never loses the key. */
export function SecretBanner({ secret, label, title, hint, onDone }: { secret: string; label: string; title?: string; hint?: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    done.current?.focus();
    return () => before?.focus?.();
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {}
  };
  return createPortal(
    <div className="secretdlg" role="presentation">
      <div className="secretdlg__box" role="alertdialog" aria-modal="true" aria-labelledby="secret-title" aria-describedby="secret-hint">
        <span className="secretdlg__icon" aria-hidden>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="8" cy="15" r="4" />
            <path d="m10.8 12.2 8.2-8.2M16 7l3 3M14 9l2 2" />
          </svg>
        </span>
        <h2 id="secret-title">{title ?? `Key “${label}” creada`}</h2>
        <p id="secret-hint">{hint ?? "Cópiala ahora. Por seguridad no se vuelve a mostrar."}</p>
        <div className="secretdlg__field">
          <code className="secret">{secret}</code>
          <button type="button" className="secretdlg__copy" onClick={copy} data-copied={copied || undefined}>
            {copied ? "Copiada ✓" : "Copiar"}
          </button>
        </div>
        <button ref={done} type="button" className="cbtn cbtn--primary secretdlg__done" onClick={onDone}>
          Ya la guardé
        </button>
      </div>
    </div>,
    document.body,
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

/**
 * Confirmation for something that cannot be undone (or is hard to). It always says WHAT happens
 * ("what you lose") and whether it can be reversed, and the confirm button repeats the action
 * ("Quitar acceso"), never a bare "Sí". Cancel has the focus, so Enter never destroys by accident.
 */
export function ConfirmDialog({
  title,
  effects,
  reversible,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  /** What will happen, one short sentence each */
  effects: string[];
  /** How to undo it, or why it cannot be undone */
  reversible: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const tid = useId();
  const did = useId();
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus?.();
    };
  }, [onCancel]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="cfm" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="cfm__box" role="alertdialog" aria-modal="true" aria-labelledby={tid} aria-describedby={did}>
        <span className="cfm__icon" aria-hidden>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3 2.5 20h19L12 3Z" />
            <path d="M12 10v4M12 17.2v.1" />
          </svg>
        </span>
        <h2 id={tid} className="cfm__title">
          {title}
        </h2>
        <div id={did}>
          <p className="cfm__lead">Si continúas:</p>
          <ul className="cfm__list">
            {effects.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className="cfm__rev">{reversible}</p>
        </div>
        <div className="cfm__btns">
          <button ref={cancel} type="button" className="cbtn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="cbtn cbtn--solid-danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Where you are, and a way back: every step but the last is a button that goes there. */
export function Crumbs({ items }: { items: { label: string; onClick?: () => void }[] }) {
  return (
    <nav className="crumbs" aria-label="Ruta de navegación">
      <ol>
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${i}-${it.label}`}>
              {last || !it.onClick ? (
                <span aria-current={last ? "page" : undefined}>{it.label}</span>
              ) : (
                <button type="button" onClick={it.onClick}>
                  {it.label}
                </button>
              )}
              {!last && (
                <span className="crumbs__sep" aria-hidden>
                  ›
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The button that STARTS a destructive action: always red with a trash can, so it is never mistaken for a normal one. */
export function DangerBtn({ children, className = "", icon = true, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: boolean }) {
  return (
    <button type="button" {...rest} className={`cbtn cbtn--danger dgr ${className}`}>
      {icon && <IconTrash size={16} aria-hidden />}
      <span>{children}</span>
    </button>
  );
}
