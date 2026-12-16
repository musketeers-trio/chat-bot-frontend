"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { saveRules, type Company } from "./platform";

/**
 * Brand knowledge (BETA): where Maker learns a company from (its website, CRM, sales decks,
 * Drive/Notion), what it learned (value proposition, audience, tone, key messages) and what it
 * suggests from that. The super admin turns the beta on per company.
 *
 * PROTOTYPE: everything lives in this browser and the "learning" is simulated (a timer and
 * sample content, clearly labeled in the UI). Files never leave the browser: only their names
 * are kept. The real flow is the backend's: see docs/knowledge-contract.md.
 */

export type SourceKind = "web" | "crm" | "docs" | "drive";

export const SOURCE_KINDS: Record<SourceKind, { label: string; hint: string; unit: [string, string] }> = {
  web: { label: "Sitio web", hint: "Páginas, blog y preguntas frecuentes", unit: ["página", "páginas"] },
  crm: { label: "CRM", hint: "HubSpot, Salesforce o Pipedrive", unit: ["registro", "registros"] },
  docs: { label: "Documentos", hint: "Presentaciones comerciales, PDF, Word", unit: ["documento", "documentos"] },
  drive: { label: "Drive o Notion", hint: "Carpetas y espacios de trabajo", unit: ["archivo", "archivos"] },
};

export const CRM_PROVIDERS = ["HubSpot", "Salesforce", "Pipedrive"] as const;
export const DRIVE_PROVIDERS = ["Google Drive", "Notion"] as const;

export type Source = {
  id: string;
  companyId: string;
  kind: SourceKind;
  /** What it is: the URL, the provider, or the file names */
  label: string;
  addedAt: number;
  /** Simulated reading time */
  durationMs: number;
  /** How many pages/records/files it read */
  items: number;
};

export type SourceStatus = "learning" | "ready";
export type SourceView = Source & { status: SourceStatus; progress: number };

export type Profile = {
  valueProp: string;
  audience: string;
  tone: string[];
  messages: string[];
  avoid: string[];
  /** true while it is sample content the company has not reviewed */
  sample: boolean;
  updatedAt: number;
};

export type SuggestionKind = "regla" | "respuesta" | "contenido";
export type Suggestion = {
  id: string;
  companyId: string;
  kind: SuggestionKind;
  title: string;
  body: string;
  /** For "regla": the line added to the company's extra rules when applied */
  rule?: string;
  from: SourceKind;
  status: "new" | "applied" | "dismissed";
  at: number;
};

type Store = {
  enabled: Record<string, boolean>;
  /** Companies that asked for the beta: when (cleared when the admin decides) */
  requests: Record<string, number>;
  sources: Source[];
  profiles: Record<string, Profile>;
  suggestions: Suggestion[];
};

const KEY = "cb.knowledge.v1";
const EVENT = "cb-knowledge";
// The demo company starts with the beta on, so there is something to try
const SEED: Store = { enabled: { c_acme: true }, requests: {}, sources: [], profiles: {}, suggestions: [] };
let cache: Store | null = null;

function read(): Store {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? { ...SEED, ...(JSON.parse(raw) as Partial<Store>) } : SEED;
  } catch {
    cache = SEED;
  }
  return cache;
}
function write(next: Store) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      cb();
    }
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}
const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- reads ---------- */

export function viewSource(s: Source, now: number): SourceView {
  const progress = Math.min(1, Math.max(0, (now - s.addedAt) / s.durationMs));
  return { ...s, progress, status: progress >= 1 ? "ready" : "learning" };
}

export type CompanyKnowledge = {
  enabled: boolean;
  /** When this company asked for the beta (and is still waiting) */
  requestedAt: number | null;
  sources: SourceView[];
  learning: boolean;
  profile: Profile | null;
  suggestions: Suggestion[];
};

export function knowledgeOf(st: Store, companyId: string, now: number): CompanyKnowledge {
  const sources = st.sources.filter((s) => s.companyId === companyId).map((s) => viewSource(s, now));
  return {
    enabled: !!st.enabled[companyId],
    requestedAt: !st.enabled[companyId] && st.requests?.[companyId] ? st.requests[companyId] : null,
    sources,
    learning: sources.some((s) => s.status === "learning"),
    profile: st.profiles[companyId] ?? null,
    suggestions: st.suggestions.filter((x) => x.companyId === companyId && x.status === "new"),
  };
}

/**
 * The whole store, plus a clock that ticks while something is being learned. When a source
 * finishes, its findings (sample profile and suggestions) are written once.
 */
export function useKnowledge(companies?: Company[]) {
  const st = useSyncExternalStore(subscribe, read, () => SEED);
  const [now, setNow] = useState(0);
  const busy = st.sources.some((s) => now === 0 || now - s.addedAt < s.durationMs);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = requestAnimationFrame(tick);
    if (!busy) return () => cancelAnimationFrame(first);
    const t = window.setInterval(tick, 250);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(t);
    };
  }, [busy]);

  // findings arrive when a source finishes reading
  useEffect(() => {
    if (!now) return;
    const done = st.sources.filter((s) => now - s.addedAt >= s.durationMs);
    const pending = done.filter((s) => !st.suggestions.some((x) => x.from === s.kind && x.companyId === s.companyId) || !st.profiles[s.companyId]);
    if (!pending.length) return;
    let next = st;
    for (const s of pending) next = learnFrom(next, s, companies?.find((c) => c.id === s.companyId));
    if (next !== st) write(next);
  }, [now, st, companies]);

  return { st, now: now || 0 };
}

/* ---------- simulated learning (sample content, labeled as such in the UI) ---------- */

function learnFrom(st: Store, s: Source, c?: Company): Store {
  const name = c && !c.name.includes("@") ? c.name : "tu empresa";
  let profiles = st.profiles;
  if (!profiles[s.companyId]) {
    profiles = {
      ...profiles,
      [s.companyId]: {
        valueProp: `${name} resuelve lo que sus clientes necesitan de forma clara y rápida, con un trato cercano de principio a fin.`,
        audience: "Personas y equipos que buscan una respuesta confiable sin rodeos.",
        tone: ["Cercano", "Claro", "Seguro"],
        messages: ["Respuestas rápidas y sin letra pequeña", "Acompañamiento real, no solo un producto", "Fácil de empezar"],
        avoid: ["Tecnicismos sin explicar", "Prometer precios o fechas", "Tono de urgencia"],
        sample: true,
        updatedAt: Date.now(),
      },
    };
  }
  const has = (k: SourceKind) => st.suggestions.some((x) => x.from === k && x.companyId === s.companyId);
  const add: Omit<Suggestion, "id" | "companyId" | "status" | "at">[] = [];
  if (!has(s.kind)) {
    if (s.kind === "web") {
      add.push({ kind: "regla", from: "web", title: "Hablar de tú y en frases cortas", body: "Tu sitio usa un tono cercano y directo. ¿Lo agrego a las reglas para que Maker suene igual?", rule: "Habla de tú, en frases cortas y sin tecnicismos." });
      add.push({ kind: "respuesta", from: "web", title: "Responder “¿qué hacen?” con tu propuesta de valor", body: "Cuando alguien pregunte qué hace la empresa, Maker abrirá con tu propuesta de valor en una frase y ofrecerá un siguiente paso." });
    }
    if (s.kind === "crm") add.push({ kind: "contenido", from: "crm", title: "Una pregunta frecuente sin respuesta", body: "En el CRM se repiten preguntas sobre tiempos de entrega que tu sitio no responde. Conviene escribir una respuesta base para que Maker no improvise." });
    if (s.kind === "docs") add.push({ kind: "contenido", from: "docs", title: "Unificar cómo llaman a su producto", body: "La presentación comercial y el sitio usan nombres distintos para lo mismo. Elegir uno ayuda a que Maker suene consistente." });
    if (s.kind === "drive") add.push({ kind: "regla", from: "drive", title: "Derivar a una persona en temas de contrato", body: "Tus documentos internos piden que los contratos los vea un asesor. ¿Lo agrego a las reglas?", rule: "Si preguntan por contratos o condiciones legales, ofrece hablar con una persona del equipo." });
  }
  return {
    ...st,
    profiles,
    suggestions: [...st.suggestions, ...add.map((x) => ({ ...x, id: uid(), companyId: s.companyId, status: "new" as const, at: Date.now() }))],
  };
}

/* ---------- actions ---------- */

export function setBeta(companyId: string, on: boolean) {
  const st = read();
  const requests = { ...(st.requests ?? {}) };
  delete requests[companyId]; // deciding answers the request either way
  write({ ...st, enabled: { ...st.enabled, [companyId]: on }, requests });
}

/** A company asks the Maker team for the beta. */
export function requestBeta(companyId: string) {
  const st = read();
  write({ ...st, requests: { ...(st.requests ?? {}), [companyId]: Date.now() } });
}

/** Companies waiting for the beta, oldest first (for the admin). */
export const betaRequests = (st: Store) =>
  Object.entries(st.requests ?? {})
    .filter(([id]) => !st.enabled[id])
    .sort((a, b) => a[1] - b[1])
    .map(([companyId, at]) => ({ companyId, at }));

export function addSource(companyId: string, kind: SourceKind, label: string, items: number) {
  const st = read();
  const src: Source = { id: uid(), companyId, kind, label, items, addedAt: Date.now(), durationMs: 5200 + Math.round(Math.random() * 2600) };
  write({ ...st, sources: [...st.sources, src] });
}

export function removeSource(id: string) {
  const st = read();
  write({ ...st, sources: st.sources.filter((s) => s.id !== id) });
}

export function relearnSource(id: string) {
  const st = read();
  write({ ...st, sources: st.sources.map((s) => (s.id === id ? { ...s, addedAt: Date.now() } : s)) });
}

export function saveProfile(companyId: string, patch: Partial<Profile>) {
  const st = read();
  const cur = st.profiles[companyId];
  if (!cur) return;
  write({ ...st, profiles: { ...st.profiles, [companyId]: { ...cur, ...patch, sample: false, updatedAt: Date.now() } } });
}

/** Applying a rule suggestion really adds it to the company's rules. */
export function applySuggestion(id: string, company?: Company) {
  const st = read();
  const sg = st.suggestions.find((x) => x.id === id);
  if (!sg) return;
  if (sg.kind === "regla" && sg.rule && company) {
    const extra = company.rules.extra.trim();
    if (!extra.includes(sg.rule)) saveRules(company.id, { ...company.rules, extra: extra ? `${extra}\n${sg.rule}` : sg.rule }, company.limits);
  }
  write({ ...st, suggestions: st.suggestions.map((x) => (x.id === id ? { ...x, status: "applied" } : x)) });
}

export function dismissSuggestion(id: string) {
  const st = read();
  write({ ...st, suggestions: st.suggestions.map((x) => (x.id === id ? { ...x, status: "dismissed" } : x)) });
}

/** "1 página", "12 páginas" */
export const itemsLabel = (kind: SourceKind, n: number) => `${n} ${SOURCE_KINDS[kind].unit[n === 1 ? 0 : 1]}`;
