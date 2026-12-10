"use client";

import { useCallback, useSyncExternalStore } from "react";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  /** "voice" when the turn happened in voice mode */
  via: "text" | "voice";
  suggestions?: string[];
  error?: boolean;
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
