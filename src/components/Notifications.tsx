"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "@/lib/auth";
import { ackCompany, activeKeys, companyByEmail, keysOf, usePlatform, type Platform } from "@/lib/platform";
import { IconBell, IconChevron } from "./icons";
import { goToPanel, panelHref } from "@/lib/panel-nav";
import { useSupport, type Ticket } from "@/lib/support";

type Note = { id: string; title: string; body: string; href: string; go: { s: string; f?: string }; tone: "ok" | "warn" | "info"; unread?: boolean; onRead?: () => void };

function notesFor(p: Platform, email: string, role: "super" | "company", tickets: Ticket[]): Note[] {
  const help = (t: Ticket, base: "/admin" | "/empresa"): Note => ({
    id: `t-${t.id}-${t.messages.length}`,
    title: role === "super" ? `${t.companyName} escribió a soporte` : "Soporte te respondió",
    body: t.subject,
    href: panelHref(base, { s: "soporte", f: t.id }),
    go: { s: "soporte", f: t.id },
    tone: "info",
    unread: true,
  });
  if (role === "super") {
    const pending = p.companies.filter((c) => c.status === "pending");
    const asks: Note[] = pending.map((c) => ({ id: `p-${c.id}`, title: `${c.name} pidió acceso`, body: "Revísala y apruébala o recházala.", href: panelHref("/admin", { s: "empresas", f: "pending" }), go: { s: "empresas", f: "pending" }, tone: "warn", unread: true }));
    const help5 = tickets.filter((t) => t.status === "open" || t.unread).slice(0, 5).map((t) => help(t, "/admin"));
    return [...help5, ...asks];
  }
  const c = companyByEmail(p, email);
  if (!c) return [];
  const out: Note[] = [];
  if (c.notice)
    out.push({
      id: "notice",
      title: c.notice === "approved" ? "¡Fuiste aprobado!" : "Tu cuenta está activa otra vez",
      body: "Ya puedes usar el chat, crear keys y conectar tu IA.",
      href: panelHref("/empresa", { s: "resumen" }),
      go: { s: "resumen" },
      tone: "ok",
      unread: true,
      onRead: () => void ackCompany(c.id),
    });
  if (c.status === "approved" && activeKeys(keysOf(p, c.id)).length === 0)
    out.push({ id: "key", title: "Crea tu primera key", body: "Sin key tu app no puede conectarse a Maker.", href: panelHref("/empresa", { s: "keys" }), go: { s: "keys" }, tone: "warn" });
  if (c.status === "approved" && !c.byok)
    out.push({ id: "ai", title: "Conecta tu proveedor de IA", body: "Maker responde con tu propia key de IA.", href: panelHref("/empresa", { s: "ia" }), go: { s: "ia" }, tone: "warn" });
  for (const t of tickets.filter((x) => x.unread).slice(0, 3)) out.push(help(t, "/empresa"));
  return out;
}

/** Bell with the important things: news (unread) and pending setup. */
export function Notifications({ className = "" }: { className?: string }) {
  const p = usePlatform();
  const session = useSession();
  const { tickets } = useSupport();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    // the popover lives in <body> (glass ancestors would trap it): place it under the bell
    const place = () => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const vw = window.innerWidth;
      const width = Math.min(360, vw - 24);
      setPos({ top: r.bottom + 10, left: Math.min(Math.max(r.right - width, 12), vw - width - 12), width });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!p || !session) return null;
  const notes = notesFor(p, session.email, session.role, tickets ?? []);
  const unread = notes.filter((n) => n.unread).length;
  const label = notes.length === 0 ? "Notificaciones" : `Notificaciones: ${notes.length}${unread ? `, ${unread} nuevas` : ""}`;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={`bell ${className}`}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tip={open ? undefined : "Notificaciones"}
        data-tip-pos="bottom"
        data-tour="bell"
      >
        <IconBell />
        {notes.length > 0 && <i className="bell__dot" data-unread={unread > 0} aria-hidden />}
      </button>
      {open && pos && createPortal(
        <div ref={popRef} className="notes" role="dialog" aria-label="Notificaciones" style={{ top: pos.top, left: pos.left, width: pos.width }}>
          <div className="notes__head">
            <b>Notificaciones</b>
            {unread > 0 && (
              <button
                className="notes__read"
                onClick={() => notes.forEach((n) => n.onRead?.())}
              >
                Marcar como leídas
              </button>
            )}
          </div>
          {notes.length === 0 ? (
            <p className="notes__empty">Todo al día. Aquí te avisamos lo importante.</p>
          ) : (
            <ul>
              {notes.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.href}
                    className="notes__item"
                    data-tone={n.tone}
                    onClick={(e) => {
                      n.onRead?.();
                      setOpen(false);
                      // already on the panel: switch section in place (no page load); otherwise the link navigates
                      if (goToPanel(n.go)) e.preventDefault();
                    }}
                  >
                    <i aria-hidden />
                    <span className="min-w-0 flex-1">
                      <b>{n.title}</b>
                      <small>{n.body}</small>
                    </span>
                    {n.unread && <em className="notes__new">Nuevo</em>}
                    <IconChevron size={16} className="shrink-0 opacity-50" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
