"use client";

import { useSyncExternalStore } from "react";
import type { Assistant } from "./assistants";
import { logEvent } from "./office-trace";

/**
 * What the assistants want to tell the person ("Te toca"): a question, something to approve, or a heads-up.
 *
 * PROVISIONAL: no server sends these yet (docs/backend-pending.md, item 14). Until it does, they are kept in
 * this browser and can only be made by the "Simular aviso" buttons, so every one is marked `demo` and the
 * screens say so. When the endpoint exists, only `read`/`save` below change.
 */

export type NoticeKind = "pregunta" | "aprobacion" | "aviso";
export const NOTICE_KINDS: Record<NoticeKind, string> = { pregunta: "Pregunta", aprobacion: "Aprobación", aviso: "Aviso" };

export type Notice = {
  id: string;
  assistantId: string;
  assistantName: string;
  at: number;
  kind: NoticeKind;
  text: string;
  /** Quick answers. A "pregunta" also accepts free text. */
  options: string[];
  status: "abierto" | "respondido";
  answer?: string;
  answeredAt?: number;
  demo: boolean;
};

const KEY = "cb.office.inbox.v1.";
const MAX = 200;
const EMPTY: Notice[] = [];
const cache = new Map<string, Notice[]>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const KINDS = Object.keys(NOTICE_KINDS) as NoticeKind[];

function parse(raw: unknown): Notice[] {
  if (!Array.isArray(raw)) return [];
  const out: Notice[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.assistantId !== "string" || typeof o.at !== "number" || typeof o.text !== "string" || !KINDS.includes(o.kind as NoticeKind)) continue;
    out.push({
      id: o.id.slice(0, 64),
      assistantId: o.assistantId.slice(0, 64),
      assistantName: typeof o.assistantName === "string" ? o.assistantName.slice(0, 40) : "",
      at: o.at,
      kind: o.kind as NoticeKind,
      text: o.text.slice(0, 600),
      options: Array.isArray(o.options) ? o.options.filter((x): x is string => typeof x === "string").slice(0, 4).map((x) => x.slice(0, 60)) : [],
      status: o.status === "respondido" ? "respondido" : "abierto",
      ...(typeof o.answer === "string" ? { answer: o.answer.slice(0, 600) } : {}),
      ...(typeof o.answeredAt === "number" ? { answeredAt: o.answeredAt } : {}),
      demo: o.demo !== false,
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, MAX);
}

function read(companyId: string): Notice[] {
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

function save(companyId: string, next: Notice[]) {
  cache.set(companyId, next);
  try {
    localStorage.setItem(KEY + companyId, JSON.stringify(next));
  } catch {}
  emit();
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

export function useInbox(companyId: string): Notice[] {
  return useSyncExternalStore(
    subscribe,
    () => read(companyId),
    () => EMPTY,
  );
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

/** Something an assistant wants to say. Only one open notice per assistant: a new one replaces the old. */
export function raiseNotice(companyId: string, a: Pick<Assistant, "id" | "name">, n: { kind: NoticeKind; text: string; options?: string[] }, demo = true): Notice {
  const cur = read(companyId).filter((x) => !(x.assistantId === a.id && x.status === "abierto"));
  const item: Notice = { id: newId(), assistantId: a.id, assistantName: a.name, at: Date.now(), kind: n.kind, text: n.text.slice(0, 600), options: (n.options ?? []).slice(0, 4), status: "abierto", demo };
  save(companyId, [item, ...cur].slice(0, MAX));
  return item;
}

/** The person answers (or acknowledges). The answer goes to the history, with who gave it. */
export function answerNotice(companyId: string, id: string, answer: string, actor: string) {
  const cur = read(companyId);
  const n = cur.find((x) => x.id === id);
  if (!n || n.status !== "abierto") return;
  const text = answer.trim().slice(0, 600) || "Visto";
  save(companyId, cur.map((x) => (x.id === id ? { ...x, status: "respondido", answer: text, answeredAt: Date.now() } : x)));
  logEvent(companyId, { assistantId: n.assistantId, assistantName: n.assistantName, kind: "reply", text: `Respondió a «${n.text.slice(0, 90)}»: ${text}`, actor });
  // Whoever gets an answer goes back to work on it: an open order keeps it at its desk until you mark it as done.
  if (n.kind !== "aviso") logEvent(companyId, { assistantId: n.assistantId, assistantName: n.assistantName, kind: "order", text: `Seguir con tu respuesta («${text.slice(0, 120)}») a «${n.text.slice(0, 90)}»`, actor, status: "registrada" });
}

/** A believable message for this assistant, so the demo shows something that fits its job. */
export function sampleNotice(a: Assistant, round = 0): { kind: NoticeKind; text: string; options: string[] } {
  const role = `${a.role} ${a.task}`.toLowerCase();
  const pool: { kind: NoticeKind; text: string; options: string[] }[] = /venta|compr/.test(role)
    ? [
        { kind: "aprobacion", text: "Un cliente pide un 15 % de descuento por compra grande. ¿Se lo doy?", options: ["Sí, apruébalo", "No", "Lo reviso yo"] },
        { kind: "pregunta", text: "No encuentro el precio del plan anual. ¿Me lo confirmas?", options: [] },
      ]
    : /agenda|cita|horario/.test(role)
      ? [
          { kind: "aprobacion", text: "Dos personas quieren la misma cita del jueves a las 3 p. m. ¿A quién se la doy?", options: ["A la primera", "A la segunda", "Ofrece otro horario"] },
          { kind: "aviso", text: "Hoy cancelaron 3 citas. Ya avisé a la lista de espera.", options: [] },
        ]
      : /soporte|problema|ayuda/.test(role)
        ? [
            { kind: "pregunta", text: "Varias personas reportan el mismo error al pagar. ¿Les ofrezco una solución provisional?", options: [] },
            { kind: "aviso", text: "Resolví 12 casos hoy. 2 necesitan a una persona de tu equipo.", options: [] },
          ]
        : [
            { kind: "pregunta", text: "Me preguntaron algo que no está en mis instrucciones: ¿hacen envíos internacionales?", options: [] },
            { kind: "aprobacion", text: "Quiero responder con un tono más formal a un cliente molesto. ¿Te parece?", options: ["Sí", "No, mantén el tono"] },
          ];
  return pool[round % pool.length];
}
