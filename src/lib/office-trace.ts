"use client";

import { useSyncExternalStore } from "react";

/**
 * Traceability of the office: who changed what and when, and every order given to an assistant.
 * Newest first. PROVISIONAL, like the assistants themselves: kept in this browser, one history per company,
 * until the backend stores it (see docs/backend-pending.md, section "Oficina"). Orders only get recorded here;
 * nothing executes them yet, and the screens say so.
 */

export type TraceKind = "hire" | "edit" | "order" | "remove" | "office" | "reply";
/** Life of an order. Only "registrada" exists until the server can run orders. */
export type OrderStatus = "registrada" | "en_curso" | "hecha" | "fallo";

export type TraceEvent = {
  id: string;
  at: number;
  /** null for things about the whole office */
  assistantId: string | null;
  assistantName: string;
  kind: TraceKind;
  text: string;
  /** Who did it: the session's email */
  actor: string;
  status?: OrderStatus;
  /** Same key + same assistant within the window = the same edit, updated (typing a field is one event, not fifty) */
  key?: string;
};

const KEY = "cb.office.trace.v1.";
const MAX = 300;
const EMPTY: TraceEvent[] = [];
const cache = new Map<string, TraceEvent[]>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const KINDS: TraceKind[] = ["hire", "edit", "order", "remove", "office", "reply"];
const STATUSES: OrderStatus[] = ["registrada", "en_curso", "hecha", "fallo"];

function parse(raw: unknown): TraceEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: TraceEvent[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.at !== "number" || typeof o.text !== "string" || !KINDS.includes(o.kind as TraceKind)) continue;
    out.push({
      id: o.id.slice(0, 64),
      at: o.at,
      assistantId: typeof o.assistantId === "string" ? o.assistantId.slice(0, 64) : null,
      assistantName: typeof o.assistantName === "string" ? o.assistantName.slice(0, 40) : "",
      kind: o.kind as TraceKind,
      text: o.text.slice(0, 600),
      actor: typeof o.actor === "string" ? o.actor.slice(0, 120) : "",
      ...(STATUSES.includes(o.status as OrderStatus) ? { status: o.status as OrderStatus } : {}),
      ...(typeof o.key === "string" ? { key: o.key.slice(0, 40) } : {}),
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, MAX);
}

function read(companyId: string): TraceEvent[] {
  const hit = cache.get(companyId);
  if (hit) return hit;
  let list = EMPTY;
  try {
    const raw = localStorage.getItem(KEY + companyId);
    if (raw) list = parse(JSON.parse(raw));
  } catch {}
  cache.set(companyId, list);
  return list;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key && e.key.startsWith(KEY)) {
      cache.delete(e.key.slice(KEY.length));
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

export type NewEvent = Omit<TraceEvent, "id" | "at">;

/** Adds an event. With `coalesceMs`, an event with the same key for the same assistant that is that recent is updated instead. */
export function logEvent(companyId: string, e: NewEvent, coalesceMs = 0): TraceEvent {
  const cur = read(companyId);
  const now = Date.now();
  const last = e.key ? cur.find((x) => x.key === e.key && x.assistantId === e.assistantId) : undefined;
  let ev: TraceEvent;
  let next: TraceEvent[];
  if (last && coalesceMs > 0 && now - last.at < coalesceMs) {
    ev = { ...last, ...e, at: now };
    next = [ev, ...cur.filter((x) => x.id !== last.id)];
  } else {
    ev = { ...e, id: newId(), at: now };
    next = [ev, ...cur];
  }
  save(companyId, next.slice(0, MAX));
  return ev;
}

function save(companyId: string, next: TraceEvent[]) {
  cache.set(companyId, next);
  try {
    localStorage.setItem(KEY + companyId, JSON.stringify(next));
  } catch {}
  emit();
}

/** An order is pending until someone closes it (the server will, one day). */
export const isPending = (e: TraceEvent) => e.kind === "order" && (e.status === "registrada" || e.status === "en_curso");

/** How many open orders each assistant has: the ones with none have nothing to do. */
export function pendingByAssistant(events: TraceEvent[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of events) if (e.assistantId && isPending(e)) out.set(e.assistantId, (out.get(e.assistantId) ?? 0) + 1);
  return out;
}

/** Closes (or reopens) an order by hand. Leaves its own line in the history so nothing changes without a trace. */
export function setOrderStatus(companyId: string, eventId: string, status: OrderStatus, actor: string) {
  const cur = read(companyId);
  const ev = cur.find((x) => x.id === eventId);
  if (!ev || ev.kind !== "order" || ev.status === status) return;
  save(companyId, cur.map((x) => (x.id === eventId ? { ...x, status } : x)));
  logEvent(companyId, { assistantId: ev.assistantId, assistantName: ev.assistantName, kind: "edit", text: status === "hecha" ? `Marcó como hecha la orden «${ev.text.slice(0, 80)}»` : `Reabrió la orden «${ev.text.slice(0, 80)}»`, actor });
}

export function useTrace(companyId: string): TraceEvent[] {
  return useSyncExternalStore(
    subscribe,
    () => read(companyId),
    () => EMPTY,
  );
}

export const ORDER_STATUS: Record<OrderStatus, { label: string; hint: string }> = {
  registrada: { label: "Registrada", hint: "Anotada en el historial. Aún no hay servidor que la ejecute." },
  en_curso: { label: "En curso", hint: "El asistente está en ello" },
  hecha: { label: "Hecha", hint: "Ya no está pendiente" },
  fallo: { label: "No se pudo", hint: "El asistente no pudo hacerla" },
};
