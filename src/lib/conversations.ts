"use client";

import { useCallback, useSyncExternalStore } from "react";
import { toHistory } from "./history.ts";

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
  /** Written by a person from the company (human handoff), not by the assistant. */
  author?: "human";
  /** The turn ended before the answer was complete. */
  status?: "cancelled";
  /** A tool call shown as a status line (no text, never its arguments). */
  tool?: { skill: string; state: "running" | "waiting" | "done" | "error" | "skipped"; errorCode?: string };
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
  /** Backend mode: the list arrives without messages; they are read when the thread is opened. */
  messagesLoaded?: boolean;
};

const EMPTY: Conversation[] = [];

/** Backend configured (NEXT_PUBLIC_API_URL): the database is the source of truth; otherwise this browser. */
const BACKEND = !!process.env.NEXT_PUBLIC_API_URL;
const LOCAL_KEY = "cb.conversations.v1";

/*
 * With a backend, the person's conversations live in the database: the list comes from
 * /api/backend/conversations, messages are read when a thread is opened, and the backend saves
 * each message itself while the bot answers. Only an in-memory copy is kept here.
 * What the backend does not keep: whether a turn was spoken ("via") and the suggestion chips.
 */
const API = "/api/backend/conversations";

let cache: Conversation[] | null = null;
let listLoaded = false;
const listeners = new Set<() => void>();

function read(): Conversation[] {
  if (cache) return cache;
  if (BACKEND) return EMPTY;
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    cache = raw ? (JSON.parse(raw) as Conversation[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: Conversation[]) {
  cache = next;
  if (!BACKEND) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    } catch {
      // storage full or blocked: keep working in memory
    }
  }
  listeners.forEach((l) => l());
}

type BackendConversation = { id: string; title: string | null; created_at: string; updated_at: string };

async function api<T>(path: string, init?: RequestInit): Promise<T | undefined> {
  try {
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
      cache: "no-store",
    });
    if (!res.ok) return undefined;
    return ((await res.json()) as { data: T }).data;
  } catch {
    return undefined;
  }
}

/** Reads the person's list. Threads already open keep the messages they have. */
async function loadList() {
  const rows = await api<BackendConversation[]>("");
  if (!rows) {
    listLoaded = false; // signed out or server down: try again on the next subscription
    return;
  }
  const have = new Map(read().map((c) => [c.id, c]));
  write(
    rows.map((r) => {
      const open = have.get(r.id);
      return {
        id: r.id,
        title: r.title ?? "Nueva conversación",
        createdAt: Date.parse(r.created_at),
        updatedAt: Date.parse(r.updated_at),
        messages: open?.messages ?? [],
        messagesLoaded: open?.messagesLoaded ?? false,
      };
    }),
  );
}

/** Reads the messages of a thread the first time it is opened. */
export async function loadMessages(id: string): Promise<void> {
  if (!BACKEND) return; // local threads always carry their messages
  const found = read().find((c) => c.id === id);
  if (!found || found.messagesLoaded) return;
  const rows = await api<unknown[]>(`/${id}/messages`);
  if (!rows) return;
  const messages: Message[] = toHistory(rows).map((m) => ({ ...m, via: "text" as const }));
  const current = read().find((c) => c.id === id);
  if (!current || current.messagesLoaded) return;
  // Anything sent while this request was in flight is newer than what the backend returned.
  const newest = messages.at(-1)?.createdAt ?? 0;
  const sinceOpen = current.messages.filter((m) => m.createdAt > newest);
  write(read().map((c) => (c.id === id ? { ...c, messages: [...messages, ...sinceOpen], messagesLoaded: true } : c)));
}

/** Starts the thread in the database and returns its id (the id used from then on). */
export async function createRemoteConversation(title: string): Promise<string> {
  if (!BACKEND) return uid();
  const created = await api<{ id: string }>("", { method: "POST" });
  if (!created) throw new Error("No pude crear la conversación. Inténtalo de nuevo.");
  void api(`/${created.id}`, { method: "PATCH", body: JSON.stringify({ title }) });
  return created.id;
}

/** Forget what was read for the previous person (sign-out, or signing in as someone else). */
export function resetConversations() {
  if (!BACKEND) {
    cache = null;
    listeners.forEach((l) => l());
    return;
  }
  listLoaded = false;
  write([]);
  if (listeners.size > 0) {
    listLoaded = true;
    void loadList();
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (BACKEND) {
    if (!listLoaded) {
      listLoaded = true;
      void loadList();
    }
    return () => {
      listeners.delete(cb);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_KEY) {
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

/** The person's conversations, newest first (in the backend database, or in this browser without one). */
export function useConversations() {
  const list = useSyncExternalStore(subscribe, read, () => EMPTY);

  const upsert = useCallback((conv: Conversation) => {
    const rest = read().filter((c) => c.id !== conv.id);
    write([conv, ...rest].sort((a, b) => b.updatedAt - a.updatedAt));
  }, []);

  const remove = useCallback((id: string) => {
    write(read().filter((c) => c.id !== id));
    if (!BACKEND) return;
    // If the backend refused (or was unreachable) the thread is still there: show it again.
    void api(`/${id}`, { method: "DELETE" }).then((done) => (done ? undefined : loadList()));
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
