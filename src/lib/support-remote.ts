"use client";

/**
 * Support tickets between a company and the Maker team. Everything goes through /api/backend/support/*;
 * the backend decides who sees what (a company only its own tickets, the team all of them) and what is
 * "unread" for the person asking. Contract: docs/support-contract.md.
 *
 * The list is kept in memory and refreshed every 20 s while any screen uses it, and after each change.
 */

import { useEffect, useSyncExternalStore } from "react";

export type TicketStatus = "open" | "answered" | "resolved";
export type TicketCategory = "ia" | "key" | "cuenta" | "otro";

export const CATEGORIES: Record<TicketCategory, { label: string; hint: string }> = {
  ia: { label: "Mi IA no conecta", hint: "El proveedor de IA da error o no responde" },
  key: { label: "Problema con una key", hint: "Mi app no se conecta o la key falla" },
  cuenta: { label: "Cuenta o datos", hint: "Mi perfil, mi acceso o mi estado" },
  otro: { label: "Otro", hint: "Cualquier otra cosa" },
};

export const TICKET_STATUS: Record<TicketStatus, string> = { open: "Abierto", answered: "Respondido", resolved: "Resuelto" };

export type TicketMsg = { id: string; from: "company" | "team"; text: string; at: number };
export type Ticket = {
  id: string;
  companyId: string;
  companyName: string;
  category: TicketCategory;
  subject: string;
  status: TicketStatus;
  createdAt: number;
  updatedAt: number;
  /** New activity for the person looking: a reply for a company, a new message for the team */
  unread: boolean;
  /** Snapshot of the company when it wrote, so the team does not have to ask the basics */
  context: { status: string; hasKey: boolean; hasAi: boolean };
  messages: TicketMsg[];
};

type WireMsg = { id: string; from: "company" | "team"; text: string; at: string };
type Wire = {
  id: string;
  company_id: string;
  company_name: string;
  category: TicketCategory;
  subject: string;
  status: TicketStatus;
  created_at: string;
  updated_at: string;
  unread: boolean;
  context: { status: string; has_key: boolean; has_ai: boolean };
  messages: WireMsg[];
};

const toTicket = (w: Wire): Ticket => ({
  id: w.id,
  companyId: w.company_id,
  companyName: w.company_name,
  category: w.category in CATEGORIES ? w.category : "otro",
  subject: w.subject,
  status: w.status,
  createdAt: Date.parse(w.created_at),
  updatedAt: Date.parse(w.updated_at),
  unread: !!w.unread,
  context: { status: w.context?.status ?? "", hasKey: !!w.context?.has_key, hasAi: !!w.context?.has_ai },
  messages: (w.messages ?? []).map((m) => ({ id: m.id, from: m.from, text: m.text, at: Date.parse(m.at) })),
});

export type Outcome<T = undefined> = { ok: true; data: T } | { ok: false; message: string; status: number };

async function call<T>(method: string, path: string, body?: unknown): Promise<Outcome<T>> {
  try {
    const res = await fetch(`/api/backend/${path}`, {
      method,
      headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as { data?: T; error?: unknown } | null;
    if (!res.ok || !json || json.error) {
      const message =
        res.status === 401
          ? "Tu sesión expiró. Inicia sesión de nuevo."
          : res.status === 404
            ? "No encontramos esa solicitud. Recarga la página."
            : res.status === 422
              ? "Revisa el mensaje: no se pudo enviar."
              : res.status === 429
                ? "Demasiados mensajes seguidos. Espera un momento."
                : "No pudimos completar la acción. Inténtalo de nuevo.";
      return { ok: false, message, status: res.status };
    }
    return { ok: true, data: json.data as T };
  } catch {
    return { ok: false, message: "No pudimos conectar con el servidor. Inténtalo de nuevo.", status: 0 };
  }
}

/* ---------- the shared list ---------- */

type State = { tickets: Ticket[] | null; /** the backend has no support yet */ unavailable: boolean };
let state: State = { tickets: null, unavailable: false };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
const POLL_MS = 20_000;

const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};

export async function refreshSupport(): Promise<void> {
  const r = await call<Wire[]>("GET", "support/tickets");
  if (r.ok) return set({ tickets: r.data.map(toTicket).sort((a, b) => b.updatedAt - a.updatedAt), unavailable: false });
  if (r.status === 404 || r.status === 501) return set({ tickets: [], unavailable: true });
  // any other failure: keep what is on screen
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  if (listeners.size === 1) {
    void refreshSupport();
    timer = setInterval(() => {
      if (document.visibilityState === "visible") void refreshSupport();
    }, POLL_MS);
  }
  return () => {
    listeners.delete(l);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = undefined;
    }
  };
};

const SERVER: State = { tickets: null, unavailable: false };

/** The tickets the signed-in person can see. `tickets` is null until the first answer. */
export function useSupport(): State {
  const s = useSyncExternalStore(subscribe, () => state, () => SERVER);
  useEffect(() => {
    // refresh right away when a screen opens, so a badge is never older than the screen
    void refreshSupport();
  }, []);
  return s;
}

/** Tickets that need this person's attention: for the team, those waiting for a reply; for a company, unread replies. */
export const needsAttention = (tickets: Ticket[] | null, role: "super" | "company") =>
  (tickets ?? []).filter((t) => (role === "super" ? t.status === "open" || t.unread : t.unread)).length;

/* ---------- actions ---------- */

async function change<T>(r: Promise<Outcome<T>>): Promise<Outcome<T>> {
  const out = await r;
  if (out.ok) await refreshSupport();
  return out;
}

export const createTicket = (v: { category: TicketCategory; subject: string; message: string }) =>
  change(call<{ id: string }>("POST", "support/tickets", { category: v.category, subject: v.subject.trim(), message: v.message.trim() }));

export const replyTicket = (id: string, text: string) => change(call<Wire>("POST", `support/tickets/${id}/messages`, { text: text.trim() }));

export const resolveTicket = (id: string) => change(call<Wire>("POST", `support/tickets/${id}/resolve`, {}));

export const markTicketRead = (id: string) => change(call<unknown>("POST", `support/tickets/${id}/read`, {}));
