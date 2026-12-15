"use client";

import { useCallback, useSyncExternalStore } from "react";

/** A file shared in a message. Images keep a small preview; documents only their name, type and size. */
export type Attachment = {
  id: string;
  kind: "image" | "doc";
  name: string;
  type: string;
  size: number;
  /** Small JPEG data URL (images only), for the thread */
  preview?: string;
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  /** "voice" when the turn happened in voice mode */
  via: "text" | "voice";
  suggestions?: string[];
  error?: boolean;
  attachments?: Attachment[];
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
};

const KEY = "cb.conversations.v1";
const EMPTY: Conversation[] = [];

let cache: Conversation[] | null = null;
const listeners = new Set<() => void>();

function read(): Conversation[] {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? (JSON.parse(raw) as Conversation[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: Conversation[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: keep working in memory
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export const uid = () => crypto.randomUUID();

export function titleFrom(text: string) {
  const t = text.trim().replace(/\s+/g, " ");
  return t.length > 42 ? `${t.slice(0, 42)}…` : t || "Nueva conversación";
}

/** Conversations persisted in localStorage, newest first. */
export function useConversations() {
  const list = useSyncExternalStore(subscribe, read, () => EMPTY);

  const upsert = useCallback((conv: Conversation) => {
    const rest = read().filter((c) => c.id !== conv.id);
    write([conv, ...rest].sort((a, b) => b.updatedAt - a.updatedAt));
  }, []);

  const remove = useCallback((id: string) => {
    write(read().filter((c) => c.id !== id));
  }, []);

  const get = useCallback((id: string | null) => (id ? read().find((c) => c.id === id) ?? null : null), []);

  return { list, upsert, remove, get };
}

export function groupByDay(list: Conversation[], now: number) {
  const day = 86_400_000;
  const startToday = new Date(now).setHours(0, 0, 0, 0);
  const groups: { label: string; items: Conversation[] }[] = [
    { label: "Hoy", items: [] },
    { label: "Ayer", items: [] },
    { label: "Últimos 7 días", items: [] },
    { label: "Anteriores", items: [] },
  ];
  for (const c of list) {
    if (c.updatedAt >= startToday) groups[0].items.push(c);
    else if (c.updatedAt >= startToday - day) groups[1].items.push(c);
    else if (c.updatedAt >= startToday - 7 * day) groups[2].items.push(c);
    else groups[3].items.push(c);
  }
  return groups.filter((g) => g.items.length);
}

/* ---------- search ---------- */

/** lower case, no accents: "Canción" and "cancion" match */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export type SearchHit = {
  conv: Conversation;
  /** where it matched: in the title, or a piece of a message around the match */
  inTitle: boolean;
  snippet: { before: string; match: string; after: string } | null;
};

/** Conversations whose title or messages contain the query, newest first. */
export function searchConversations(list: Conversation[], query: string): SearchHit[] {
  const q = fold(query.trim());
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const conv of list) {
    const inTitle = fold(conv.title).includes(q);
    let snippet: SearchHit["snippet"] = null;
    for (const m of conv.messages) {
      const text = m.content.replace(/\s+/g, " ");
      const at = fold(text).indexOf(q);
      if (at < 0) continue;
      const start = Math.max(0, at - 28);
      snippet = {
        before: (start > 0 ? "…" : "") + text.slice(start, at),
        match: text.slice(at, at + q.length),
        after: text.slice(at + q.length, at + q.length + 60) + (at + q.length + 60 < text.length ? "…" : ""),
      };
      break;
    }
    if (inTitle || snippet) hits.push({ conv, inTitle, snippet });
  }
  return hits;
}

/** Split a title around the query for highlighting. */
export function highlight(text: string, query: string): { before: string; match: string; after: string } | null {
  const q = fold(query.trim());
  const at = q ? fold(text).indexOf(q) : -1;
  if (at < 0) return null;
  return { before: text.slice(0, at), match: text.slice(at, at + q.length), after: text.slice(at + q.length) };
}
