"use client";

import Link from "next/link";
import { useSession } from "@/lib/auth";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Character, type BotState } from "../character/Character";
import {
  IconCheck,
  IconPlay,
  IconPlus,
  IconSend,
  IconSparkle,
  IconStop,
  IconTrash,
} from "../icons";
import { setTheme, useTheme } from "../ThemeToggle";
import { SURFACES, type Surface,
  ACCENTS,
  HEADERS,
  TONES,
  resetSettings,
  useApplyLook,
  useSettings,
  type HeaderStyle,
  type Settings,
  type Tone,
} from "@/lib/settings";
import { COSTUMES } from "@/lib/costumes";
import { SEASON_PREFS, type SeasonPref } from "@/lib/season";
import { OrbAvatar } from "../character/Orb";
import { VoiceExplorer, recallVoice, rememberVoice } from "./VoiceExplorer";
import {
  browserVoices,
  resetVoiceCache,
  speak,
  useSpeechSupport,
  type SpeakHandle,
} from "@/lib/speech";

type Voice = {
  id: string;
  name: string;
  description: string;
  previewUrl?: string | null;
  library?: boolean;
};
type VoiceGroup = { title: string; voices: Voice[] };
type VoiceList = {
  status: "loading" | "ready" | "error";
  provider: string | null;
  groups: VoiceGroup[];
  needsPaid: boolean;
  error?: string;
};

const SAMPLE: Record<Tone, (n: string) => string> = {
  cercano: (n) => `¡Hola${n}! Soy Maker. Así suena mi voz cuando charlamos.`,
  profesional: (n) =>
    `Hola${n}, soy Maker. Estoy listo para ayudarte con lo que necesites.`,
  divertido: (n) => `¡Holaaa${n}! Soy Maker, ¿empezamos algo genial?`,
  calmado: (n) => `Hola${n}… soy Maker. Tranquilo, aquí estoy para ayudarte.`,
};

/**
 * "Crea tu asistente": live preview on the left, settings on the right.
 * Every change is saved instantly in this browser and applies to the chat.
 */
export function Studio() {
  useApplyLook();
  const [s, update] = useSettings();
  const session = useSession();
  const theme = useTheme();
  const support = useSpeechSupport();
  const [preview, setPreview] = useState<BotState>("idle");
  const [saved, setSaved] = useState(0);
  const [tab, setTab] = useState<TabId>("apariencia");
  const playing = useRef<SpeakHandle | null>(null);

  const set = (patch: Partial<Settings>, voiceChanged = false) => {
    update(patch);
    if (voiceChanged) resetVoiceCache();
    setSaved((n) => n + 1);
  };

  const play = () => {
    playing.current?.cancel();
    setPreview("speaking");
    const h = speak(
      SAMPLE[s.tone](s.userName.trim() ? `, ${s.userName.trim()}` : ""),
    );
    playing.current = h;
    h.promise.then(() => playing.current === h && setPreview("idle"));
  };
  const stop = () => {
    playing.current?.cancel();
    setPreview("idle");
  };
  useEffect(() => () => playing.current?.cancel(), []);

  return (
    <div className="stud relative z-10 mx-auto flex min-h-dvh max-w-[1240px] flex-col px-4 pb-10 sm:px-6">
      <header className="flex items-center justify-between py-4">
        <Link
          href={session?.role === "super" ? "/" : "/empresa"}
          className="glass glass-hover flex items-center gap-2 rounded-full px-4 py-2 text-sm text-muted hover:text-fg"
        >
          {session?.role === "super" ? "← Volver al chat" : "← Volver a mi panel"}
        </Link>
        <div className="flex items-center gap-2">
          <SavedBadge tick={saved} />
          <button
            onClick={() => {
              resetSettings();
              resetVoiceCache();
              setSaved((n) => n + 1);
            }}
            className="glass glass-hover rounded-full px-4 py-2 text-sm text-muted hover:text-fg"
          >
            Restablecer
          </button>
        </div>
      </header>

      <div className="grid flex-1 grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[400px_minmax(0,1fr)]">
        {/* ---------- live preview ---------- */}
        <div className="sticky top-2 z-20 lg:top-6">
          <PreviewCard
            s={s}
            state={preview}
            onTalk={preview === "speaking" ? stop : play}
          />
        </div>

        {/* ---------- settings ---------- */}
        <section className="glass rise rounded-[32px] p-5 sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.75rem]">
                Crea <span className="text-gradient">tu asistente</span>
              </h1>
              <p className="mt-1 text-sm text-muted">
                Cada cambio se guarda solo y se aplica al chat.
              </p>
            </div>
            <Tabs value={tab} onChange={setTab} />
          </div>
          <div className="mt-6">
            {tab === "apariencia" && (
              <div
                key="apariencia"
                className="fade-up grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-6 xl:grid-cols-2"
              >
                <Field label="Estilo del panel" wide>
                  <div className="grid grid-cols-3 gap-2">
                    {PANEL_PRESETS.map((pr) => (
                      <Tile key={pr.id} on={presetOf(s) === pr.id} onClick={() => set(pr.patch)} label={pr.label}>
                        <PresetThumb id={pr.id} />
                      </Tile>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-subtle">
                    {PANEL_PRESETS.find((pr) => pr.id === presetOf(s))?.hint ?? "Personalizado: ajustaste superficies o fondo a tu gusto."}
                  </p>
                </Field>
                <Field label="Tema">
                  <div className="grid grid-cols-2 gap-2">
                    {(["light", "dark"] as const).map((t) => (
                      <Tile
                        key={t}
                        on={theme === t}
                        onClick={() => setTheme(t)}
                        label={t === "light" ? "Claro" : "Oscuro"}
                      >
                        <ThemeThumb dark={t === "dark"} />
                      </Tile>
                    ))}
                  </div>
                </Field>
                <Field label="Estilo de cabecera">
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(HEADERS) as HeaderStyle[]).map((h) => (
                      <Tile
                        key={h}
                        on={s.header === h}
                        onClick={() => set({ header: h })}
                        label={HEADERS[h].label}
                      >
                        <HeaderThumb kind={h} />
                      </Tile>
                    ))}
                  </div>
                </Field>
                <Field label="Superficies">
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(SURFACES) as Surface[]).map((k) => (
                      <Tile key={k} on={s.surface === k} onClick={() => set({ surface: k })} label={SURFACES[k].label}>
                        <SurfaceThumb kind={k} />
                      </Tile>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-subtle">{SURFACES[s.surface].hint}.</p>
                </Field>
                <Field label="Tinte del lienzo">
                  <Range value={s.tint} onChange={(v) => set({ tint: v })} label="Tinte del color de acento" left="Neutro" right="Color" />
                  <p className="mt-2 text-xs text-subtle">Cuánto del color de acento llega al marco, al lienzo y a las tarjetas.</p>
                </Field>
                <Field label="Fondo animado">
                  <div className="grid grid-cols-2 gap-2">
                    {(["aurora", "off"] as const).map((k) => (
                      <Tile key={k} on={s.ambient === k} onClick={() => set({ ambient: k })} label={k === "aurora" ? "Aurora líquida" : "Sin fondo"}>
                        <AuroraThumb off={k === "off"} />
                      </Tile>
                    ))}
                  </div>
                  <div className={`mt-3 ${s.ambient === "off" ? "pointer-events-none opacity-40" : ""}`}>
                    <Range value={s.ambientLevel} onChange={(v) => set({ ambientLevel: v })} label="Intensidad del fondo" left="Suave" right="Intenso" />
                  </div>
                </Field>
                <Field label="Temporada">
                  <div className="grid grid-cols-3 gap-2">
                    {SEASON_PREFS.map((o) => (
                      <Tile key={o.id} on={s.season === o.id} onClick={() => set({ season: o.id })} label={o.label}>
                        <SeasonThumb kind={o.id} />
                      </Tile>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-subtle">
                    {s.season === "off" ? "Sin decoración de temporada." : `${SEASON_PREFS.find((o) => o.id === s.season)?.hint}: Maker se pone gorro, cae nieve y los colores se vuelven festivos.`}
                  </p>
                </Field>
                <Field label="Color de acento">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {ACCENTS.map((a) => (
                      <Swatch
                        key={a.hex}
                        color={a.hex}
                        label={a.label}
                        on={s.accent === a.hex}
                        onClick={() => set({ accent: a.hex })}
                      />
                    ))}
                    <CustomColor
                      value={s.accent}
                      on={!ACCENTS.some((a) => a.hex === s.accent)}
                      onChange={(hex) => set({ accent: hex })}
                    />
                  </div>
                </Field>
              </div>
            )}
            {tab === "personaje" && (
              <div key="personaje" className="fade-up grid gap-y-6">
                <Field label="Disfraz" wide>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {COSTUMES.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => set({ costume: c.id })}
                        aria-pressed={s.costume === c.id}
                        className={`flex flex-col items-center gap-2 rounded-2xl border px-2 pt-3.5 pb-3 transition ${
                          s.costume === c.id
                            ? "border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_10%,transparent)]"
                            : "border-line hover:bg-[var(--glass-solid)]"
                        }`}
                      >
                        <OrbAvatar costume={c.id} size={44} />
                        <span className="text-sm font-medium">{c.label}</span>
                      </button>
                    ))}
                  </div>
                </Field>
              </div>
            )}
            {tab === "voz" && (
              <div
                key="voz"
                className="fade-up grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-6 xl:grid-cols-2"
              >
                <Field label="Forma de hablar" wide>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(Object.keys(TONES) as Tone[]).map((t) => (
                      <button
                        key={t}
                        onClick={() => {
                          set({ tone: t }, true);
                          setTimeout(play, 60);
                        }}
                        aria-pressed={s.tone === t}
                        className={`min-w-0 rounded-2xl border px-3 py-2.5 text-left transition ${
                          s.tone === t
                            ? "border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_12%,transparent)]"
                            : "border-line hover:bg-[var(--glass-solid)]"
                        }`}
                      >
                        <span className="block truncate text-sm font-medium">
                          {TONES[t].label}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-subtle">
                          {TONES[t].hint}
                        </span>
                      </button>
                    ))}
                  </div>
                </Field>
                <VoicePicker
                  value={s.voiceId}
                  onPick={(id) => {
                    set({ voiceId: id }, true);
                    setTimeout(play, 60);
                  }}
                />
                <Field label="Activación por voz" wide>
                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">
                        Despertar con “Hola {s.name}”
                      </span>
                      <span className="mt-0.5 block text-xs text-subtle">
                        Escucha en segundo plano mientras el chat está abierto y
                        solo reacciona a esa frase. Necesita micrófono; no
                        funciona en Firefox.
                      </span>
                    </span>
                    <Switch
                      checked={s.wakeWord}
                      onChange={(v) => set({ wakeWord: v })}
                      disabled={!support.listen}
                    />
                  </label>
                </Field>
              </div>
            )}
            {tab === "contenido" && (
              <div
                key="contenido"
                className="fade-up grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-6 xl:grid-cols-2"
              >
                <Field label="¿Cómo te llamo?">
                  <input
                    value={s.userName}
                    maxLength={30}
                    onChange={(e) => set({ userName: e.target.value })}
                    className="input"
                    placeholder="Tu nombre, ej. Pablo"
                    autoComplete="given-name"
                  />
                  <p className="mt-2 text-xs text-subtle">
                    {s.name} te saludará y te hablará por tu nombre.
                  </p>
                </Field>
                <Field label="Mensaje de bienvenida" wide>
                  <textarea
                    value={s.subtitle}
                    maxLength={160}
                    rows={3}
                    onChange={(e) => set({ subtitle: e.target.value })}
                    className="input resize-none"
                  />
                </Field>
                <Field label="Preguntas sugeridas" wide>
                  <StarterEditor
                    value={s.starters}
                    onChange={(starters) => set({ starters })}
                  />
                </Field>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ---------- tabs ---------- */

type TabId = "apariencia" | "personaje" | "voz" | "contenido";
const TABS: { id: TabId; label: string }[] = [
  { id: "apariencia", label: "Apariencia" },
  { id: "personaje", label: "Personaje" },
  { id: "voz", label: "Voz" },
  { id: "contenido", label: "Contenido" },
];

/** Segmented control; arrow keys move between tabs */
function Tabs({
  value,
  onChange,
}: {
  value: TabId;
  onChange: (t: TabId) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Secciones"
      className="flex w-full gap-1 rounded-full border border-line bg-[var(--glass-solid)] p-1 sm:w-auto"
      onKeyDown={(e) => {
        const i = TABS.findIndex((t) => t.id === value);
        if (e.key === "ArrowRight") onChange(TABS[(i + 1) % TABS.length].id);
        if (e.key === "ArrowLeft")
          onChange(TABS[(i - 1 + TABS.length) % TABS.length].id);
      }}
    >
      {TABS.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          className={`flex-1 rounded-full px-3.5 py-1.5 text-sm transition sm:flex-none ${
            value === t.id
              ? "liquid-chip font-medium"
              : "text-muted hover:text-fg"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- preview ---------- */

function PreviewCard({
  s,
  state,
  onTalk,
}: {
  s: Settings;
  state: BotState;
  onTalk: () => void;
}) {
  // phones: compact row so the settings stay in view
  const compact = useSyncExternalStore(
    (cb) => {
      const m = matchMedia("(max-width: 1023px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia("(max-width: 1023px)").matches,
    () => false,
  );
  return (
    <div className="glass overflow-hidden rounded-[32px]">
      <div
        className="preview-head relative flex items-center gap-4 px-5 pt-9 pb-5 lg:flex-col lg:gap-0 lg:px-6 lg:pt-12 lg:text-center"
        data-header={s.header}
      >
        <Character
          interactive={false}
          state={state}
          size={compact ? 64 : 92}
          label={`${s.name}. Toca para oír su voz`}
          onClick={onTalk}
        />
        <div className="flex min-w-0 flex-col items-start lg:items-center">
          <p className="text-lg font-semibold tracking-tight lg:mt-6 lg:text-xl">
            {s.userName.trim()
              ? `Hola ${s.userName.trim()}, soy ${s.name}`
              : `Hola, soy ${s.name}`}
          </p>
          <p className="mt-1 line-clamp-2 hidden max-w-xs text-sm text-muted lg:block">
            {s.subtitle}
          </p>
          <button
            onClick={onTalk}
            className="glass-pill mt-2 flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium active:scale-95 lg:mt-4"
          >
            {state === "speaking" ? (
              <IconStop size={14} />
            ) : (
              <IconPlay size={14} />
            )}
            {state === "speaking" ? "Detener" : "Escuchar su voz"}
          </button>
        </div>
      </div>
      <div className="hidden space-y-3 px-5 pb-5 lg:block">
        <div className="glass rounded-3xl rounded-tl-lg px-4 py-2.5 text-sm">
          {s.userName.trim()
            ? `¡Hola, ${s.userName.trim()}! ¿En qué te ayudo hoy?`
            : "¡Hola! ¿En qué te ayudo hoy?"}
        </div>
        <div className="overflow-hidden rounded-2xl border border-line [@media(max-height:760px)]:hidden">
          <p className="flex items-center gap-2 bg-[var(--glass-solid)] px-3.5 py-2 text-xs text-subtle">
            Preguntas frecuentes
            <span className="rounded-full bg-[var(--accent)] px-1.5 py-px text-[10px] font-medium text-white">
              NUEVO
            </span>
          </p>
          {s.starters.length === 0 && (
            <p className="px-3.5 py-2.5 text-sm text-subtle">
              Sin preguntas sugeridas
            </p>
          )}
          {s.starters.map((q, i) => (
            <p
              key={i}
              className="flex items-center gap-2 border-t border-line px-3.5 py-2.5 text-sm"
            >
              <IconSparkle
                size={13}
                className="shrink-0 text-[var(--accent)]"
              />
              <span className="truncate">{q || "…"}</span>
            </p>
          ))}
        </div>
        <div className="glass flex items-center gap-2 rounded-full py-1.5 pr-1.5 pl-4">
          <span className="flex-1 text-sm text-subtle">
            Pregúntame lo que quieras…
          </span>
          <span className="glass-pill grid h-9 w-12 place-items-center rounded-full">
            <IconSend size={16} />
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------- controls ---------- */

function Field({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "xl:col-span-2" : ""}>
      <h3 className="mb-2.5 text-xs font-medium tracking-wider text-subtle uppercase">
        {label}
      </h3>
      {children}
    </div>
  );
}

function SeasonThumb({ kind }: { kind: SeasonPref }) {
  const xmas = kind !== "off";
  return (
    <span
      className="relative block h-10 w-full overflow-hidden rounded-lg"
      style={{
        background: xmas
          ? "radial-gradient(60% 80% at 25% 30%, rgba(220,38,38,.55), transparent 70%), radial-gradient(60% 80% at 80% 70%, rgba(22,163,74,.5), transparent 70%), #0b1226"
          : "radial-gradient(60% 80% at 30% 30%, color-mix(in oklab, var(--accent) 55%, transparent), transparent 70%), #0b1226",
      }}
      aria-hidden
    >
      {xmas &&
        [12, 30, 52, 70, 86, 44, 22, 62].map((x, i) => (
          <i key={i} className="absolute size-1 rounded-full bg-white/80" style={{ left: `${x}%`, top: `${(i * 23) % 80 + 8}%` }} />
        ))}
      {kind === "auto" && <b className="absolute right-1.5 bottom-1 text-[9px] font-semibold text-white/80">AUTO</b>}
    </span>
  );
}

function Tile({
  on,
  onClick,
  label,
  children,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex flex-col items-center gap-2 rounded-2xl border p-2.5 text-xs transition ${
        on
          ? "border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_10%,transparent)] text-fg"
          : "border-line text-muted hover:bg-[var(--glass-solid)]"
      }`}
    >
      {children}
      {label}
    </button>
  );
}


function ThemeThumb({ dark }: { dark: boolean }) {
  return (
    <span
      className={`relative block h-12 w-full overflow-hidden rounded-xl ${dark ? "bg-[#060a1a]" : "bg-[#f3f6fc]"}`}
    >
      <span className="absolute inset-x-0 top-0 h-5 bg-[linear-gradient(180deg,var(--accent),transparent)] opacity-70" />
      <span
        className={`absolute bottom-2 left-2 h-2 w-10 rounded-full ${dark ? "bg-white/20" : "bg-black/10"}`}
      />
      <span
        className={`absolute right-2 bottom-2 h-2 w-5 rounded-full bg-[var(--accent)]`}
      />
    </span>
  );
}

function HeaderThumb({ kind }: { kind: HeaderStyle }) {
  const bg =
    kind === "gradient"
      ? "linear-gradient(180deg, var(--accent-2), var(--accent) 35%, transparent 90%)"
      : kind === "solid"
        ? "linear-gradient(180deg, var(--accent) 0 45%, transparent 45%)"
        : "none";
  return (
    <span
      className="block h-12 w-full rounded-xl border border-line bg-[var(--bg)]"
      style={{ backgroundImage: bg }}
    />
  );
}

function Swatch({
  color,
  label,
  on,
  onClick,
}: {
  color: string;
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      aria-label={label}
      title={label}
      className={`grid size-9 place-items-center rounded-full transition ${
        on
          ? "scale-110 ring-2 ring-[var(--fg)] ring-offset-2 ring-offset-[var(--bg)]"
          : "hover:scale-110"
      }`}
      style={{
        background: color,
        boxShadow: `inset 0 1px 1px rgba(255,255,255,.5), 0 6px 14px -6px ${color}`,
      }}
    >
      {on && <IconCheck size={15} className="text-white" />}
    </button>
  );
}

function CustomColor({
  value,
  on,
  onChange,
}: {
  value: string;
  on: boolean;
  onChange: (hex: string) => void;
}) {
  return (
    <label
      title="Elige cualquier color"
      className={`relative grid size-9 cursor-pointer place-items-center rounded-full transition hover:scale-110 ${
        on
          ? "scale-110 ring-2 ring-[var(--fg)] ring-offset-2 ring-offset-[var(--bg)]"
          : ""
      }`}
      style={{
        background:
          "conic-gradient(#ef4444, #f59e0b, #84cc16, #10b981, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)",
      }}
    >
      <span
        className="size-4 rounded-full border-2 border-white"
        style={{ background: on ? value : "white" }}
      />
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
        aria-label="Color personalizado"
      />
    </label>
  );
}


function StarterEditor({
  value,
  onChange,
}: {
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <div className="space-y-2">
      {value.map((q, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            value={q}
            maxLength={60}
            onChange={(e) =>
              onChange(value.map((v, j) => (j === i ? e.target.value : v)))
            }
            className="input flex-1"
            placeholder="Escribe una pregunta…"
          />
          <button
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            className="grid size-10 shrink-0 place-items-center rounded-xl text-subtle transition hover:bg-[var(--glass-solid)] hover:text-[var(--danger)]"
            aria-label={`Quitar “${q}”`}
          >
            <IconTrash size={15} />
          </button>
        </div>
      ))}
      {value.length < 4 && (
        <button
          onClick={() => onChange([...value, ""])}
          className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-[var(--accent)] transition hover:bg-[var(--glass-solid)]"
        >
          <IconPlus size={14} /> Añadir pregunta
        </button>
      )}
    </div>
  );
}

export function VoicePicker({
  value,
  onPick,
}: {
  value: string;
  onPick: (id: string) => void;
}) {
  const [list, setList] = useState<VoiceList>({
    status: "loading",
    provider: null,
    groups: [],
    needsPaid: false,
  });
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [view, setView] = useState<"rec" | "lib" | "mine">("rec");
  const sample = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/tts/voices")
      .then((r) => r.json())
      .then(
        (j: {
          data?: {
            provider: string | null;
            groups: VoiceGroup[];
            libraryNeedsPaid: boolean;
          };
          error?: { message: string };
        }) => {
          if (!alive) return;
          if (j.error)
            return setList({
              status: "error",
              provider: null,
              groups: [],
              needsPaid: false,
              error: j.error.message,
            });
          if (j.data?.provider)
            return setList({
              status: "ready",
              provider: j.data.provider,
              groups: j.data.groups,
              needsPaid: j.data.libraryNeedsPaid,
            });
          const fill = () =>
            alive &&
            setList({
              status: "ready",
              provider: "browser",
              groups: [{ title: "Tu navegador", voices: browserVoices() }],
              needsPaid: false,
            });
          fill();
          if ("speechSynthesis" in window)
            speechSynthesis.onvoiceschanged = fill; // Chrome loads voices async
        },
      )
      .catch(
        () =>
          alive &&
          setList({
            status: "error",
            provider: null,
            groups: [],
            needsPaid: false,
            error: "No se pudo cargar.",
          }),
      );
    return () => {
      alive = false;
      sample.current?.pause();
    };
  }, []);

  // ElevenLabs' own preview clip: free, instant, doesn't use credits
  const preview = (v: Voice) => {
    sample.current?.pause();
    if (previewing === v.id || !v.previewUrl) return setPreviewing(null);
    const a = new Audio(v.previewUrl);
    sample.current = a;
    setPreviewing(v.id);
    a.onended = a.onerror = () => setPreviewing((p) => (p === v.id ? null : p));
    a.play().catch(() => setPreviewing(null));
  };

  const firstId = list.groups[0]?.voices[0]?.id;
  // default: Gaby when the plan allows library voices, otherwise the first available
  const selected =
    value && list.groups.some((g) => g.voices.some((v) => v.id === value))
      ? value
      : list.provider === "elevenlabs" && !list.needsPaid
        ? "p5EUznrYaWnafKvUkNiR"
        : firstId;

  return (
    <Field label="Voz" wide>
      {list.status === "loading" && (
        <p className="text-sm text-subtle">Cargando voces…</p>
      )}
      {list.status === "error" && (
        <p className="rounded-2xl border border-line p-3 text-sm text-muted">
          {list.error}
          {list.error?.includes("permiso") && (
            <span className="mt-1 block text-xs text-subtle">
              En ElevenLabs → MCP y API → Claves de API, edita tu clave y activa
              “Voces: lectura”.
            </span>
          )}
        </p>
      )}
      {list.status === "ready" && list.provider === "elevenlabs" && (
        <CurrentVoice
          id={selected ?? ""}
          known={list.groups.flatMap((g) => g.voices).find((v) => v.id === selected)}
          previewing={previewing}
          onPreview={preview}
        />
      )}
      {list.status === "ready" && list.provider === "elevenlabs" && (
        <div role="tablist" aria-label="Dónde buscar voces" className="mb-3 inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-[var(--glass-solid)] p-1">
          {(
            [
              ["rec", "Recomendadas"],
              ["lib", "Explorar biblioteca"],
              ["mine", "Mis voces"],
            ] as const
          ).map(([id, text]) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={`rounded-full px-3.5 py-1.5 text-sm whitespace-nowrap transition ${view === id ? "liquid-chip font-medium" : "text-muted hover:text-fg"}`}
            >
              {text}
            </button>
          ))}
        </div>
      )}
      {list.status === "ready" && list.provider === "elevenlabs" && view !== "rec" && (
        <VoiceExplorer
          key={view}
          source={view === "mine" ? "mine" : "library"}
          value={selected ?? ""}
          onPick={(v) => {
            rememberVoice(v);
            onPick(v.id);
          }}
        />
      )}
      {list.status === "ready" && (list.provider !== "elevenlabs" || view === "rec") && (
        <div className="scrollbar-thin max-h-[300px] space-y-3 overflow-y-auto rounded-2xl border border-line p-2">
          {list.groups.map((g) => (
            <div key={g.title}>
              <p className="px-2 pb-1 text-[11px] font-medium tracking-wider text-subtle uppercase">
                {g.title}
              </p>
              {g.voices.length === 0 && (
                <p className="px-2 py-1 text-sm text-subtle">
                  Sin voces disponibles.
                </p>
              )}
              <ul className="grid gap-1 sm:grid-cols-2">
                {g.voices.map((v) => {
                  const on = selected === v.id;
                  const locked = list.needsPaid && v.library;
                  return (
                    <li key={v.id} className="flex items-center gap-1">
                      <button
                        onClick={() => {
                          rememberVoice(v);
                          onPick(v.id);
                        }}
                        aria-pressed={on}
                        className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                          on
                            ? "bg-[var(--glass-strong)] ring-1 ring-[var(--accent)]"
                            : "hover:bg-[var(--glass-solid)]"
                        }`}
                      >
                        <span
                          className={`grid size-6 shrink-0 place-items-center rounded-full ${
                            on ? "glass-pill" : "border border-line"
                          }`}
                        >
                          {on && <IconCheck size={12} />}
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                            {v.name}
                            {locked && (
                              <span className="rounded-full bg-[color-mix(in_oklab,#f59e0b_20%,transparent)] px-1.5 text-[9px] font-semibold text-[#b45309] uppercase">
                                Pago
                              </span>
                            )}
                          </span>
                          {v.description && (
                            <span className="block truncate text-xs text-subtle">
                              {v.description}
                            </span>
                          )}
                        </span>
                      </button>
                      {v.previewUrl && (
                        <button
                          onClick={() => preview(v)}
                          className="grid size-8 shrink-0 place-items-center rounded-full text-subtle transition hover:bg-[var(--glass-solid)] hover:text-fg"
                          aria-label={
                            previewing === v.id
                              ? `Detener muestra de ${v.name}`
                              : `Escuchar muestra de ${v.name}`
                          }
                          title="Escuchar muestra"
                        >
                          {previewing === v.id ? (
                            <IconStop size={12} />
                          ) : (
                            <IconPlay size={12} />
                          )}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Field>
  );
}

/** The voice in use, always visible, even when it is not on the page being browsed. */
function CurrentVoice({
  id,
  known,
  previewing,
  onPreview,
}: {
  id: string;
  known?: Voice;
  previewing: string | null;
  onPreview: (v: Voice) => void;
}) {
  const v: Voice | null = known ?? (id ? (recallVoice(id) ?? { id, name: "Voz elegida", description: "", previewUrl: null }) : null);
  if (!v) return null;
  return (
    <div className="mb-3 flex items-center gap-3 rounded-2xl border border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_8%,transparent)] px-3.5 py-2.5">
      <span className="glass-pill grid size-7 shrink-0 place-items-center rounded-full">
        <IconCheck size={13} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-medium tracking-wider text-subtle uppercase">Voz actual</span>
        <span className="block truncate text-sm font-medium">{v.name}</span>
        {v.description && <span className="block truncate text-xs text-subtle">{v.description}</span>}
      </span>
      {v.previewUrl && (
        <button
          onClick={() => onPreview(v)}
          className="grid size-9 shrink-0 place-items-center rounded-full border border-line text-subtle transition hover:bg-[var(--glass-solid)] hover:text-fg"
          aria-label={previewing === v.id ? `Detener muestra de ${v.name}` : `Escuchar muestra de ${v.name}`}
          title="Escuchar muestra"
        >
          {previewing === v.id ? <IconStop size={13} /> : <IconPlay size={13} />}
        </button>
      )}
    </div>
  );
}

function Switch({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${
        checked
          ? "glass-pill"
          : "bg-[color-mix(in_oklab,var(--fg)_18%,transparent)] shadow-[inset_0_1px_2px_rgba(0,0,0,.15)]"
      }`}
    >
      <span
        className={`absolute top-1 left-1 size-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.3),0_0_0_0.5px_rgba(0,0,0,.08)] transition-transform duration-200 ${
          checked ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

/** "Guardado ✓" that flashes after each change */
function SavedBadge({ tick }: { tick: number }) {
  if (!tick) return null;
  return (
    <span
      key={tick}
      className="saved-flash glass flex items-center gap-2 rounded-full py-1.5 pr-3.5 pl-1.5 text-xs font-medium text-fg [background:color-mix(in_oklab,var(--bg)_85%,transparent)]"
      role="status"
    >
      <span className="grid size-5 place-items-center rounded-full bg-[#16a34a] text-white">
        <IconCheck size={12} strokeWidth={2.6} />
      </span>
      Guardado
    </span>
  );
}

/* ---------- surface / background controls ---------- */

function Range({ value, onChange, label, left, right }: { value: number; onChange: (v: number) => void; label: string; left: string; right: string }) {
  return (
    <div>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        className="stud__range"
        style={{ ["--p" as string]: `${value}%` }}
      />
      <div className="mt-1 flex justify-between text-[11px] text-subtle">
        <span>{left}</span>
        <span className="tabular-nums">{value}%</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

function SurfaceThumb({ kind }: { kind: Surface }) {
  return (
    <span className="sthumb" data-kind={kind} aria-hidden>
      <i />
      <b />
    </span>
  );
}

function AuroraThumb({ off }: { off: boolean }) {
  return <span className="athumb" data-off={off ? "true" : undefined} aria-hidden />;
}

/* ---------- panel presets: one click sets surfaces, tint and wallpaper together ---------- */

const PANEL_PRESETS: { id: "limpio" | "cristal" | "liquido"; label: string; hint: string; patch: Partial<Settings> }[] = [
  { id: "limpio", label: "Limpio", hint: "Blanco y líneas finas, sin fondo animado. Lo más sobrio y ligero.", patch: { surface: "flat", ambient: "off", tint: 0 } },
  { id: "cristal", label: "Cristal", hint: "Vidrio esmerilado sobre una aurora suave de tu color.", patch: { surface: "glass", ambient: "aurora", tint: 30, ambientLevel: 55 } },
  { id: "liquido", label: "Líquido", hint: "Más blur, borde de luz y aurora intensa. El más vistoso.", patch: { surface: "liquid", ambient: "aurora", tint: 45, ambientLevel: 80 } },
];

function presetOf(s: Settings): string | null {
  const hit = PANEL_PRESETS.find((p) => {
    const q = p.patch;
    return (
      s.surface === q.surface &&
      s.ambient === q.ambient &&
      s.tint === q.tint &&
      (q.ambient === "off" || s.ambientLevel === q.ambientLevel)
    );
  });
  return hit ? hit.id : null;
}

function PresetThumb({ id }: { id: "limpio" | "cristal" | "liquido" }) {
  return <span className="pthumb" data-kind={id} aria-hidden><i /><b /><em /></span>;
}
