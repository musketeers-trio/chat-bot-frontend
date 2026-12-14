"use client";

/**
 * DEMO version of support (this copy has no backend): tickets live in this browser's localStorage and are
 * shared between the company and the team accounts of the same browser. Same exports as the real one.
 */

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useSession } from "./auth";
import { companyByEmail, activeKeys, keysOf, usePlatform } from "./platform";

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
  unread: boolean;
  context: { status: string; hasKey: boolean; hasAi: boolean };
  messages: TicketMsg[];
};
export type Outcome<T = undefined> = { ok: true; data: T } | { ok: false; message: string; status: number };

type Stored = Omit<Ticket, "unread"> & { unreadFor: { super: boolean; company: boolean } };
const KEY = "cb.demo.support.v1";
const EVENT = "cb-demo-support";
const EMPTY: Stored[] = [];

let all: Stored[] = EMPTY;
let loaded = false;
const load = () => {
  try {
    const raw = localStorage.getItem(KEY);
    all = raw ? (JSON.parse(raw) as Stored[]) : EMPTY;
  } catch {
    all = EMPTY;
  }
  loaded = true;
};
const save = (next: Stored[]) => {
  all = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
};
const subscribe = (cb: () => void) => {
  if (!loaded) load();
  const on = () => {
    load();
    cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", on);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", on);
  };
};

type Viewer = { role: "super" | "company"; companyId: string; companyName: string; context: Ticket["context"] };
let viewer: Viewer | null = null;
const uid = () => Math.random().toString(36).slice(2, 10);

export function useSupport(): { tickets: Ticket[] | null; unavailable: boolean } {
  const session = useSession();
  const p = usePlatform();
  const raw = useSyncExternalStore(subscribe, () => all, () => EMPTY);
  const v = useMemo<Viewer | null>(() => {
    if (!session || !p) return null;
    if (session.role === "super") return { role: "super", companyId: "", companyName: "", context: { status: "", hasKey: false, hasAi: false } };
    const c = companyByEmail(p, session.email);
    if (!c) return null;
    return { role: "company", companyId: c.id, companyName: c.name, context: { status: c.status, hasKey: activeKeys(keysOf(p, c.id)).length > 0, hasAi: !!c.byok } };
  }, [session, p]);
  useEffect(() => {
    viewer = v;
  }, [v]);
  const tickets = useMemo<Ticket[] | null>(() => {
    if (!v) return null;
    return raw
      .filter((t) => v.role === "super" || t.companyId === v.companyId)
      .map(({ unreadFor, ...t }) => ({ ...t, unread: unreadFor[v.role] }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [raw, v]);
  return { tickets, unavailable: false };
}

export const needsAttention = (tickets: Ticket[] | null, role: "super" | "company") =>
  (tickets ?? []).filter((t) => (role === "super" ? t.status === "open" || t.unread : t.unread)).length;

export async function refreshSupport(): Promise<void> {
  load();
  window.dispatchEvent(new Event(EVENT));
}

const fail = (message: string): Outcome<never> => ({ ok: false, message, status: 0 });

export async function createTicket(v: { category: TicketCategory; subject: string; message: string }): Promise<Outcome<{ id: string }>> {
  if (!viewer || viewer.role !== "company") return fail("Solo una empresa puede crear solicitudes.");
  const now = Date.now();
  const t: Stored = {
    id: uid(),
    companyId: viewer.companyId,
    companyName: viewer.companyName,
    category: v.category,
    subject: v.subject.trim(),
    status: "open",
    createdAt: now,
    updatedAt: now,
    context: viewer.context,
    messages: [{ id: uid(), from: "company", text: v.message.trim(), at: now }],
    unreadFor: { super: true, company: false },
  };
  save([t, ...all]);
  return { ok: true, data: { id: t.id } };
}

export async function replyTicket(id: string, text: string): Promise<Outcome<unknown>> {
  if (!viewer) return fail("Tu sesión expiró. Inicia sesión de nuevo.");
  const from = viewer.role === "super" ? "team" : "company";
  const now = Date.now();
  save(
    all.map((t) =>
      t.id !== id
        ? t
        : {
            ...t,
            status: from === "team" ? "answered" : "open",
            updatedAt: now,
            messages: [...t.messages, { id: uid(), from, text: text.trim(), at: now }],
            unreadFor: from === "team" ? { super: false, company: true } : { super: true, company: false },
          },
    ),
  );
  return { ok: true, data: null };
}

export async function resolveTicket(id: string): Promise<Outcome<unknown>> {
  save(all.map((t) => (t.id === id ? { ...t, status: "resolved", updatedAt: Date.now() } : t)));
  return { ok: true, data: null };
}

export async function markTicketRead(id: string): Promise<Outcome<unknown>> {
  if (!viewer) return fail("");
  const role = viewer.role;
  save(all.map((t) => (t.id === id ? { ...t, unreadFor: { ...t.unreadFor, [role]: false } } : t)));
  return { ok: true, data: null };
}
