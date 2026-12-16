"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CHANNELS, areaInfo, freeSeats, lookFor, ROLES, suggestName, type Assistant, type Channel, type HireDraft, type Look, type OfficeConfig, type Seat } from "@/lib/assistants";
import { TONES, type Tone } from "@/lib/settings";
import { IconX } from "../../icons";
import { Field } from "../ui";
import { Avatar } from "./Avatar";
import { DeskPicker } from "./DeskPicker";
import { LookEditor } from "./LookEditor";
import { canWebGL, useReducedMotion } from "./webgl";

const CharacterPreview = dynamic(() => import("./CharacterPreview"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-[13px] text-subtle">Armando…</div> });

const STEPS = ["Qué hará", "Quién es", "Cómo trabaja"];
const FOCUSABLE = 'button:not(:disabled), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Hiring in three short steps: what it does, who it is, how it works (and which desk). The desk defaults to the first free one. */
export function Hire({ list, cfg, preferred, initial, onCancel, onHire }: { list: Assistant[]; cfg: OfficeConfig; preferred: Seat | null; initial: string; onCancel: () => void; onHire: (d: HireDraft) => void }) {
  const taken = list.map((a) => a.name);
  const [seat, setSeat] = useState<Seat | null>(() => preferred ?? freeSeats(cfg, list)[0] ?? null);
  const [step, setStep] = useState(0);
  const [roleId, setRoleId] = useState<string | null>(null);
  const [task, setTask] = useState("");
  const [skip, setSkip] = useState(0);
  const [name, setName] = useState(() => suggestName(taken));
  const [channel, setChannel] = useState<Channel>("web");
  const [look, setLook] = useState<Look>(() => lookFor(suggestName(taken)));
  const [touched, setTouched] = useState(false);
  const reduced = useReducedMotion();
  const [gl] = useState(() => canWebGL());
  const [tone, setTone] = useState<Tone>("cercano");
  const [instructions, setInstructions] = useState("");
  const [voice, setVoice] = useState<"f" | "m" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // Every step starts at its top.
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [step]);

  // Focus goes in when it opens and back to whatever opened it when it closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("textarea, input")?.focus();
    return () => before?.focus?.();
  }, []);

  const role = ROLES.find((r) => r.id === roleId);
  const canNext = step === 0 ? task.trim().length >= 8 : step === 1 ? name.trim().length > 0 : true;

  const submit = () => onHire({ name: name.trim(), role: role?.label ?? "Asistente", task, instructions, channel, tone, look, seat: seat ?? undefined, voiceId: voice ? `gender:${voice}` : undefined });
  const rename = (n: string) => {
    setName(n);
    // Until you shape the look yourself, it follows the name; after that it stays as you left it.
    if (!touched) setLook(lookFor(n.trim() || "Asistente"));
  };
  const shape = (p: Partial<Look>) => (setTouched(true), setLook((l) => ({ ...l, ...p })));
  const next = () => (step < 2 ? setStep(step + 1) : submit());

  return createPortal(
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
      onKeyDown={(e) => {
        if (e.key === "Escape") return onCancel();
        if (e.key !== "Tab" || !box.current) return;
        const els = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
    >
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="hire-title" className="glass panel flex max-h-[92vh] min-h-[min(640px,92vh)] w-full max-w-2xl flex-col">
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div>
              <h2 id="hire-title" className="text-xl font-semibold tracking-tight">
                Contratar a un asistente
              </h2>
              <p className="text-sm text-muted">
                Paso {step + 1} de {STEPS.length}: {STEPS[step]}
              </p>
            </div>
          </div>
          <button type="button" onClick={onCancel} className="tool" aria-label="Cerrar" data-tip="Cerrar" data-tip-pos="left">
            <IconX size={18} />
          </button>
        </header>

        <div ref={body} className="mt-5 grid min-h-0 flex-1 content-start gap-4 overflow-y-auto pr-1">
          {step === 0 && (
            <>
              {cfg.floors.length > 1 && (
                <div role="radiogroup" aria-label="Oficina del asistente" className="grid gap-1.5">
                  <p className="text-sm font-medium">¿Para qué oficina?</p>
                  {cfg.floors.length > 4 ? (
                    <select
                      aria-label="Oficina del asistente"
                      className="input !py-2.5"
                      value={seat ? (areaInfo(cfg, seat.areaId)?.floor ?? 0) : 0}
                      onChange={(e) => {
                        const s = freeSeats(cfg, list).find((x) => x.floor === Number(e.target.value));
                        if (s) setSeat(s);
                      }}
                    >
                      {cfg.floors.map((f, i) => {
                        const n = freeSeats(cfg, list).filter((s) => s.floor === i).length;
                        return (
                          <option key={i} value={i} disabled={!n}>
                            {f.name} · {n ? `${n} libres` : "llena"}
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                  <div className="flex flex-wrap gap-2">
                    {cfg.floors.map((f, i) => {
                      const spots = freeSeats(cfg, list).filter((s) => s.floor === i);
                      const here = seat ? areaInfo(cfg, seat.areaId)?.floor === i : false;
                      return (
                        <button
                          key={i}
                          type="button"
                          role="radio"
                          aria-checked={here}
                          disabled={!spots.length}
                          onClick={() => setSeat(spots[0])}
                          className="rounded-full border border-line bg-[var(--glass-solid)] px-3.5 py-1.5 text-sm transition hover:bg-[var(--glass-strong)] disabled:opacity-50 aria-checked:border-[var(--accent)] aria-checked:font-medium aria-checked:shadow-[0_0_0_1px_var(--accent)]"
                        >
                          {f.name}
                          <span className="ml-1.5 text-muted">{spots.length ? `${spots.length} libres` : "llena"}</span>
                        </button>
                      );
                    })}
                  </div>
                  )}
                </div>
              )}
              <div role="radiogroup" aria-label="Puestos sugeridos" className="flex flex-wrap gap-2">
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    role="radio"
                    aria-checked={roleId === r.id}
                    onClick={() => (setRoleId(r.id), setTask(r.task), setChannel(r.channel))}
                    className="rounded-full border border-line bg-[var(--glass-solid)] px-3.5 py-1.5 text-sm transition hover:bg-[var(--glass-strong)] aria-checked:border-[var(--accent)] aria-checked:font-medium aria-checked:shadow-[0_0_0_1px_var(--accent)]"
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <Field label="¿Qué hará este asistente?" hint="Una frase, como se lo explicarías a una persona nueva.">
                {({ id, describedBy }) => (
                  <textarea id={id} aria-describedby={describedBy} className="input min-h-[96px] resize-y !py-2.5" maxLength={280} value={task} onChange={(e) => (setTask(e.target.value), setRoleId(null))} placeholder="Responde las dudas de pedidos por WhatsApp" />
                )}
              </Field>
            </>
          )}

          {step === 1 && (
            <>
              <div className="grid gap-4 sm:grid-cols-[190px_minmax(0,1fr)]">
                <div className="sm:sticky sm:top-0 sm:self-start">
                  <div className="h-[220px] overflow-hidden rounded-2xl border border-line bg-[var(--glass-solid)]" role="img" aria-label={`Así se verá ${name.trim() || "tu asistente"} en la oficina`}>
                    {gl ? <CharacterPreview look={look} initial={initial} reduced={reduced} /> : <div className="grid h-full place-items-center"><Avatar look={look} initial={initial} size={120} /></div>}
                  </div>
                  <p className="mt-1.5 text-center text-[12.5px] text-subtle">{gl ? "Arrastra para girarlo" : "Vista previa"}</p>
                </div>
                <div className="grid content-start gap-4">
                  <div role="radiogroup" aria-label="Voz del personaje" className="grid gap-1.5">
                    <p className="text-sm font-medium">Su voz en la oficina</p>
                    <div className="flex gap-2">
                      {([["f", "Mujer"], ["m", "Hombre"]] as const).map(([v, label]) => {
                        const on = (voice ?? (["largo", "coletas", "mono"].includes(look.hairStyle) ? "f" : "m")) === v;
                        return (
                          <button key={v} type="button" role="radio" aria-checked={on} onClick={() => setVoice(v)} className="rounded-full border border-line bg-[var(--glass-solid)] px-3.5 py-1.5 text-sm transition hover:bg-[var(--glass-strong)] aria-checked:border-[var(--accent)] aria-checked:font-medium aria-checked:shadow-[0_0_0_1px_var(--accent)]">
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <Field label="¿Cómo se llama?">
                    {({ id }) => (
                      <div className="flex gap-2">
                        <input id={id} className="input !py-2.5 min-w-0 flex-1" maxLength={40} value={name} onChange={(e) => rename(e.target.value)} autoComplete="off" />
                        <button type="button" className="cbtn" onClick={() => (setSkip(skip + 1), rename(suggestName(taken, skip + 1)))}>
                          Otro nombre
                        </button>
                      </div>
                    )}
                  </Field>
                  <LookEditor look={look} onChange={shape} />
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <p className="text-sm font-medium">Dónde trabaja</p>
              <div role="radiogroup" aria-label="Canal" className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(CHANNELS) as Channel[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={channel === c}
                    onClick={() => setChannel(c)}
                    className="rounded-2xl border border-line bg-[var(--glass-solid)] p-3.5 text-left transition hover:bg-[var(--glass-strong)] aria-checked:border-[var(--accent)] aria-checked:shadow-[0_0_0_1px_var(--accent)]"
                  >
                    <span className="block text-[15px] font-medium">{CHANNELS[c].label}</span>
                    <span className="mt-0.5 block text-[13px] text-muted">{CHANNELS[c].hint}</span>
                  </button>
                ))}
              </div>
              <p className="mt-1 text-sm font-medium">Cómo habla</p>
              <div role="radiogroup" aria-label="Forma de hablar" className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(TONES) as Tone[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={tone === t}
                    onClick={() => setTone(t)}
                    className="rounded-2xl border border-line bg-[var(--glass-solid)] p-3.5 text-left transition hover:bg-[var(--glass-strong)] aria-checked:border-[var(--accent)] aria-checked:shadow-[0_0_0_1px_var(--accent)]"
                  >
                    <span className="block text-[15px] font-medium">{TONES[t].label}</span>
                    <span className="mt-0.5 block text-[13px] text-muted">{TONES[t].hint}</span>
                  </button>
                ))}
              </div>
              <p className="mt-1 text-sm font-medium">Dónde se sienta</p>
              <DeskPicker cfg={cfg} list={list} value={seat} onPick={setSeat} />
              <Field label="Instrucciones" hint="Opcional. Qué debe y qué no debe hacer. Lo puedes cambiar después.">
                {({ id, describedBy }) => <textarea id={id} aria-describedby={describedBy} className="input min-h-[96px] resize-y !py-2.5" maxLength={1000} value={instructions} onChange={(e) => setInstructions(e.target.value)} />}
              </Field>
            </>
          )}
        </div>

        <footer className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
          <button type="button" className="cbtn" onClick={() => (step === 0 ? onCancel() : setStep(step - 1))}>
            {step === 0 ? "Cancelar" : "Atrás"}
          </button>
          <button type="button" className="cbtn cbtn--primary glass-pill" disabled={!canNext} onClick={next}>
            {step < 2 ? "Siguiente" : `Contratar a ${name.trim() || "asistente"}`}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
