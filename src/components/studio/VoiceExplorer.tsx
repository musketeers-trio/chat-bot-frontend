"use client";

import { useEffect, useRef, useState } from "react";
import { IconCheck, IconPlay, IconStop } from "../icons";

/**
 * Browse the ElevenLabs voice library (or the account's own voices): search, filters and pages.
 * Everything goes through /api/tts/voices/search, which keeps the key on the server.
 */

export type ExplorerVoice = {
  id: string;
  name: string;
  description: string;
  previewUrl: string | null;
  gender: string;
  age: string;
  accent: string;
  language: string;
  useCase: string;
  category: string;
  library: boolean;
};

type Page = {
  voices: ExplorerVoice[];
  hasMore: boolean;
  total: number | null;
  nextToken: string | null;
};

const PAGE_SIZE = 24;

const GENDER: Record<string, string> = {
  female: "Mujer",
  male: "Hombre",
  neutral: "Neutral",
};
const AGE: Record<string, string> = {
  young: "Joven",
  middle_aged: "Adulta",
  old: "Mayor",
};
const USE: Record<string, string> = {
  conversational: "Conversación",
  narrative_story: "Narración",
  characters_animation: "Personajes",
  social_media: "Redes sociales",
  informative_educational: "Educativa",
  advertisement: "Publicidad",
  entertainment_tv: "Entretenimiento",
};
const LANG: Record<string, string> = {
  es: "Español",
  en: "Inglés",
  pt: "Portugués",
  fr: "Francés",
  it: "Italiano",
  de: "Alemán",
  ja: "Japonés",
  ko: "Coreano",
  zh: "Chino",
  hi: "Hindi",
  ar: "Árabe",
  nl: "Neerlandés",
  pl: "Polaco",
  tr: "Turco",
  ru: "Ruso",
};
const ACCENT: Record<string, string> = {
  "latin american": "Latino",
  mexican: "Mexicano",
  colombian: "Colombiano",
  argentine: "Argentino",
  peninsular: "Castellano",
  american: "Americano",
  british: "Británico",
  australian: "Australiano",
};
const CATEGORY: Record<string, string> = {
  professional: "Profesional",
  high_quality: "Alta calidad",
  famous: "Famosa",
};
const SORT: Record<string, string> = {
  trending: "En tendencia",
  cloned_by_count: "Más guardadas",
  usage_character_count_1y: "Más usadas",
  created_date: "Más nuevas",
};

type Filters = {
  q: string;
  language: string;
  accent: string;
  gender: string;
  age: string;
  useCase: string;
  category: string;
  sort: string;
};
const DEFAULTS: Filters = {
  q: "",
  language: "es",
  accent: "",
  gender: "",
  age: "",
  useCase: "",
  category: "",
  sort: "trending",
};

async function fetchVoices(
  query: string,
  signal: AbortSignal,
): Promise<{ ok: true; page: Page } | { ok: false; error: string }> {
  try {
    const res = await fetch(`/api/tts/voices/search?${query}`, {
      signal,
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as {
      data?: Page;
      error?: { message: string };
    } | null;
    if (!res.ok || !json?.data)
      return {
        ok: false,
        error:
          json?.error?.message ??
          "No pudimos cargar las voces. Inténtalo de nuevo.",
      };
    return { ok: true, page: json.data };
  } catch {
    return {
      ok: false,
      error: "No pudimos cargar las voces. Revisa tu conexión.",
    };
  }
}

const label = (map: Record<string, string>, v: string) =>
  map[v] ?? v.replace(/_/g, " ");

/* The picked voice's name is remembered in this browser, so the "current voice" card can show it
   even when the voice is not on the page being browsed. */
const KEY = "cb.voice.meta";
export function rememberVoice(
  v:
    | ExplorerVoice
    | {
        id: string;
        name: string;
        description: string;
        previewUrl?: string | null;
      },
) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        id: v.id,
        name: v.name,
        description: v.description,
        previewUrl: v.previewUrl ?? null,
      }),
    );
  } catch {}
}
export function recallVoice(id: string): {
  id: string;
  name: string;
  description: string;
  previewUrl: string | null;
} | null {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return m && m.id === id ? m : null;
  } catch {
    return null;
  }
}

function Select({
  value,
  onChange,
  label: aria,
  options,
  anyLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  options: [string, string][];
  anyLabel?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={aria}
      data-on={!!value && value !== DEFAULTS.sort}
      className="h-9 max-w-full cursor-pointer rounded-full border border-line bg-[var(--glass-solid)] px-3 pr-7 text-[13px] text-fg data-[on=true]:border-[var(--accent)] data-[on=true]:bg-[color-mix(in_oklab,var(--accent)_10%,transparent)]"
    >
      {anyLabel !== undefined && <option value="">{anyLabel}</option>}
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

function ChipGroup({
  title,
  value,
  onChange,
  options,
}: {
  title: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <div
      role="group"
      aria-label={title}
      className="grid gap-1.5 sm:grid-cols-[88px_1fr] sm:items-center sm:gap-3"
    >
      <span className="text-xs font-medium text-subtle">{title}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, l]) => {
          const on = value === v;
          return (
            <button
              key={v || "any"}
              onClick={() => onChange(on && v !== "" ? "" : v)}
              aria-pressed={on}
              className={`h-8 rounded-full border px-3 text-[13px] transition ${
                on
                  ? "border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] font-medium text-fg"
                  : "border-line text-muted hover:bg-[var(--glass-solid)] hover:text-fg"
              }`}
            >
              {l}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function VoiceExplorer({
  source,
  value,
  onPick,
}: {
  source: "library" | "mine";
  value: string;
  onPick: (v: ExplorerVoice) => void;
}) {
  const [f, setF] = useState<Filters>(DEFAULTS);
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(0);
  const [tokens, setTokens] = useState<(string | null)[]>([null]); // "mine": token that opens page i
  const [data, setData] = useState<Page | null>(null); // last page that loaded (kept while the next one loads)
  const [result, setResult] = useState<{ key: string; error: string } | null>(
    null,
  );
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [panel, setPanel] = useState(false);
  const [attempt, setAttempt] = useState(0); // bumped by "Reintentar"
  const audio = useRef<HTMLAudioElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const mine = source === "mine";

  useEffect(() => {
    const t = setTimeout(() => setDebounced(f.q.trim()), 350);
    return () => clearTimeout(t);
  }, [f.q]);

  // any new search or filter starts again from the first page
  const filterKey = [
    debounced,
    f.language,
    f.accent,
    f.gender,
    f.age,
    f.useCase,
    f.category,
    f.sort,
  ].join("|");
  const lastKey = useRef(filterKey);
  useEffect(() => {
    if (lastKey.current === filterKey) return;
    lastKey.current = filterKey;
    setPage(0);
    setTokens([null]);
  }, [filterKey]);

  const token = tokens[page] ?? null;
  const reqKey = [source, token, page, filterKey, attempt].join("|");
  const status: "loading" | "ready" | "error" =
    result?.key !== reqKey ? "loading" : result.error ? "error" : "ready";
  const error = result?.error ?? "";
  useEffect(() => {
    const ctl = new AbortController();
    const q = new URLSearchParams({ source });
    if (debounced) q.set("q", debounced);
    if (mine) {
      if (token) q.set("token", token);
    } else {
      q.set("page", String(page));
      q.set("sort", f.sort);
      for (const [k, v] of [
        ["language", f.language],
        ["accent", f.accent],
        ["gender", f.gender],
        ["age", f.age],
        ["use_case", f.useCase],
        ["category", f.category],
      ] as const)
        if (v) q.set(k, v);
    }
    void fetchVoices(q.toString(), ctl.signal).then((r) => {
      if (ctl.signal.aborted) return;
      listRef.current?.scrollTo({ top: 0 });
      if (r.ok) setData(r.page);
      setResult({ key: reqKey, error: r.ok ? "" : r.error });
    });
    return () => ctl.abort();
    // reqKey stands for every input above (source, token, page and the filters)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqKey]);

  useEffect(() => () => audio.current?.pause(), []);

  // the filters float over the list: a click outside or Escape closes them
  useEffect(() => {
    if (!panel) return;
    const away = (e: MouseEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setPanel(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPanel(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [panel]);

  const preview = (v: ExplorerVoice) => {
    audio.current?.pause();
    if (previewing === v.id || !v.previewUrl) return setPreviewing(null);
    const a = new Audio(v.previewUrl);
    audio.current = a;
    setPreviewing(v.id);
    a.onended = a.onerror = () => setPreviewing((p) => (p === v.id ? null : p));
    a.play().catch(() => setPreviewing(null));
  };

  const set = (patch: Partial<Filters>) => setF((x) => ({ ...x, ...patch }));
  const FILTER_KEYS = [
    "language",
    "accent",
    "gender",
    "age",
    "useCase",
    "category",
  ] as const;
  const count = FILTER_KEYS.filter((k) => f[k] !== DEFAULTS[k]).length;
  const dirty = count > 0;
  const chips = FILTER_KEYS.filter(
    (k) => f[k] !== DEFAULTS[k] || k === "language",
  ).flatMap((k) => {
    const v = f[k];
    if (!v)
      return k === "language" ? [{ key: k, text: "Todos los idiomas" }] : [];
    const map = {
      language: LANG,
      accent: ACCENT,
      gender: GENDER,
      age: AGE,
      useCase: USE,
      category: CATEGORY,
    }[k];
    return [{ key: k, text: label(map, v) }];
  });
  const pages = data?.total
    ? Math.max(1, Math.ceil(data.total / PAGE_SIZE))
    : null;

  const next = () => {
    if (!data?.hasMore) return;
    if (mine)
      setTokens((t) => (t.length > page + 1 ? t : [...t, data.nextToken]));
    setPage((p) => p + 1);
  };

  return (
    <div className="space-y-3">
      <div ref={barRef} className="relative">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={f.q}
            maxLength={60}
            onChange={(e) => set({ q: e.target.value })}
            placeholder={
              mine
                ? "Buscar en tus voces…"
                : "Buscar por nombre o estilo (ej. cálida, narrador)…"
            }
            aria-label="Buscar voces"
            className="input !h-10 min-w-[200px] flex-1"
          />
          {!mine && (
            <>
              <button
                onClick={() => setPanel((o) => !o)}
                aria-expanded={panel}
                aria-controls="voice-filters"
                className={`flex h-10 items-center gap-2 rounded-full border px-4 text-sm transition ${
                  panel || count > 0
                    ? "border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_10%,transparent)]"
                    : "border-line hover:bg-[var(--glass-solid)]"
                }`}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  aria-hidden
                >
                  <path d="M4 6h16M7 12h10M10 18h4" />
                </svg>
                Filtros
                {count > 0 && (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-semibold text-white">
                    {count}
                  </span>
                )}
              </button>
              <Select
                value={f.sort}
                onChange={(sort) => set({ sort })}
                label="Ordenar"
                options={Object.entries(SORT)}
              />
            </>
          )}
        </div>

        {!mine && panel && (
          <div
            id="voice-filters"
            className="grid gap-3 rounded-2xl border border-line bg-[var(--glass-solid)] p-3.5"
            role="region"
            aria-label="Filtros de voces"
          >
            <div className="grid gap-1.5 sm:grid-cols-[88px_1fr] sm:items-center sm:gap-3">
              <label
                htmlFor="voice-lang"
                className="text-xs font-medium text-subtle"
              >
                Idioma
              </label>
              <select
                id="voice-lang"
                value={f.language}
                onChange={(e) =>
                  set({
                    language: e.target.value,
                    accent:
                      e.target.value === "es" || e.target.value === "en"
                        ? f.accent
                        : "",
                  })
                }
                className="h-8 w-full max-w-[220px] cursor-pointer rounded-full border border-line bg-transparent px-3 pr-7 text-[13px] text-fg"
              >
                <option value="">Todos los idiomas</option>
                {Object.entries(LANG).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <ChipGroup
              title="Género"
              value={f.gender}
              onChange={(gender) => set({ gender })}
              options={Object.entries(GENDER)}
            />
            <ChipGroup
              title="Edad"
              value={f.age}
              onChange={(age) => set({ age })}
              options={Object.entries(AGE)}
            />
            {(f.language === "es" ||
              f.language === "en" ||
              f.language === "") && (
              <ChipGroup
                title="Acento"
                value={f.accent}
                onChange={(accent) => set({ accent })}
                options={Object.entries(ACCENT).filter(([k]) =>
                  f.language === "en"
                    ? ["american", "british", "australian"].includes(k)
                    : f.language === "es"
                      ? !["american", "british", "australian"].includes(k)
                      : true,
                )}
              />
            )}
            <ChipGroup
              title="Uso"
              value={f.useCase}
              onChange={(useCase) => set({ useCase })}
              options={Object.entries(USE)}
            />
            <ChipGroup
              title="Calidad"
              value={f.category}
              onChange={(category) => set({ category })}
              options={Object.entries(CATEGORY).filter(([k]) => k !== "famous")}
            />
            <div className="flex items-center justify-between pt-0.5">
              <button
                onClick={() =>
                  setF((x) => ({ ...DEFAULTS, q: x.q, sort: x.sort }))
                }
                disabled={count === 0}
                className="text-[13px] font-medium text-[var(--accent)] disabled:opacity-40"
              >
                Limpiar filtros
              </button>
              <button
                onClick={() => setPanel(false)}
                className="h-8 rounded-full bg-[var(--fg)] px-4 text-[13px] font-medium text-[var(--bg)]"
              >
                Listo
              </button>
            </div>
          </div>
        )}
      </div>

      {!mine && !panel && chips.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          aria-label="Filtros activos"
        >
          {chips.map((c) => (
            <button
              key={c.key}
              onClick={() =>
                set({
                  [c.key]: c.key === "language" ? "" : "",
                } as Partial<Filters>)
              }
              className="flex h-7 items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] pl-3 pr-2 text-[12.5px] text-fg transition hover:bg-[color-mix(in_oklab,var(--accent)_20%,transparent)]"
              aria-label={`Quitar filtro ${c.text}`}
            >
              {c.text}
              <span aria-hidden className="text-subtle">
                ✕
              </span>
            </button>
          ))}
        </div>
      )}

      <p className="px-1 text-xs text-subtle" aria-live="polite">
        {status === "loading" && !data
          ? "Buscando voces…"
          : status === "error"
            ? ""
            : data && data.voices.length === 0
              ? "Sin resultados"
              : data
                ? data.total
                  ? `${new Intl.NumberFormat("es-CO").format(data.total)} voces · página ${page + 1}${pages ? ` de ${new Intl.NumberFormat("es-CO").format(pages)}` : ""}`
                  : `Página ${page + 1}`
                : ""}
      </p>

      {status === "error" ? (
        <div className="rounded-2xl border border-line p-4 text-sm text-muted">
          {error}
          <button
            onClick={() => setAttempt((n) => n + 1)}
            className="ml-2 font-medium text-[var(--accent)] underline underline-offset-4"
          >
            Reintentar
          </button>
          {error.includes("permiso") && (
            <span className="mt-1 block text-xs text-subtle">
              En ElevenLabs → MCP y API → Claves de API, edita tu clave y activa
              “Voces: lectura”.
            </span>
          )}
        </div>
      ) : status === "loading" && !data ? (
        <ul
          className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3"
          aria-busy="true"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <li
              key={i}
              className="h-[76px] animate-pulse rounded-2xl bg-[color-mix(in_oklab,var(--fg)_6%,transparent)]"
            />
          ))}
        </ul>
      ) : data && data.voices.length === 0 ? (
        <div className="rounded-2xl border border-line p-6 text-center text-sm text-muted">
          No encontramos voces con esos filtros.
          {dirty && (
            <button
              onClick={() =>
                setF((x) => ({ ...DEFAULTS, q: x.q, sort: x.sort }))
              }
              className="mt-2 block w-full font-medium text-[var(--accent)]"
            >
              Quitar filtros
            </button>
          )}
        </div>
      ) : (
        <div
          ref={listRef}
          className="scrollbar-thin max-h-[360px] overflow-y-auto overscroll-contain rounded-2xl pr-1"
        >
          <ul
            className={`grid gap-2 transition-opacity sm:grid-cols-2 ${status === "loading" ? "opacity-60" : ""}`}
          >
            {data?.voices.map((v) => {
              const on = value === v.id;
              const tags = [
                GENDER[v.gender] ?? v.gender,
                AGE[v.age] ?? "",
                ACCENT[v.accent] ?? v.accent,
              ].filter(Boolean);
              return (
                <li key={v.id} className="flex items-stretch gap-1">
                  <button
                    onClick={() => onPick(v)}
                    aria-pressed={on}
                    className={`flex min-w-0 flex-1 items-start gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition ${
                      on
                        ? "border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_10%,transparent)]"
                        : "border-line hover:bg-[var(--glass-solid)]"
                    }`}
                  >
                    <span
                      className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${on ? "glass-pill" : "border border-line"}`}
                    >
                      {on && <IconCheck size={12} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {v.name}
                      </span>
                      {tags.length > 0 && (
                        <span className="block truncate text-xs text-subtle">
                          {tags.join(" · ")}
                        </span>
                      )}
                      {(v.useCase || v.category) && (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {v.useCase && (
                            <span className="rounded-full bg-[color-mix(in_oklab,var(--fg)_8%,transparent)] px-2 py-0.5 text-[10.5px] text-muted">
                              {label(USE, v.useCase)}
                            </span>
                          )}
                          {v.category === "professional" && (
                            <span className="rounded-full bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] px-2 py-0.5 text-[10.5px] text-[var(--accent)]">
                              Profesional
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                  {v.previewUrl && (
                    <button
                      onClick={() => preview(v)}
                      className="grid w-10 shrink-0 place-items-center rounded-2xl border border-line text-subtle transition hover:bg-[var(--glass-solid)] hover:text-fg"
                      aria-label={
                        previewing === v.id
                          ? `Detener muestra de ${v.name}`
                          : `Escuchar muestra de ${v.name}`
                      }
                      title="Escuchar muestra (no gasta créditos)"
                    >
                      {previewing === v.id ? (
                        <IconStop size={13} />
                      ) : (
                        <IconPlay size={13} />
                      )}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {data && (page > 0 || data.hasMore) && status !== "error" && (
        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            disabled={page === 0 || status === "loading"}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="h-9 rounded-full border border-line px-4 text-sm transition hover:bg-[var(--glass-solid)] disabled:opacity-40"
          >
            ← Anterior
          </button>
          <span className="text-xs text-subtle">Página {page + 1}</span>
          <button
            disabled={!data.hasMore || status === "loading"}
            onClick={next}
            className="h-9 rounded-full border border-line px-4 text-sm transition hover:bg-[var(--glass-solid)] disabled:opacity-40"
          >
            Siguiente →
          </button>
        </div>
      )}
    </div>
  );
}
