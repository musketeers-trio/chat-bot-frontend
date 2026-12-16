"use client";

import { useEffect, useRef, useState } from "react";
import { goToPanel } from "@/lib/panel-nav";
import { COSTUMES } from "@/lib/costumes";
import { addFromCatalog, addUploaded, detectEmotion, EMOTION_IDS, EMOTIONS, emotionReady, faceFor, FRAME_IDS, FRAMES, framesFor, generateEmotionImage, generateFrameImage, imageFromFile, MAX_AVATARS, removeAvatar, saveAvatar, useAvatars, type Anim, type Avatar, type EmotionCfg, type EmotionId, type FrameId } from "@/lib/avatars";
import { Character } from "../character/Character";
import { startTalkingEnvelope } from "@/lib/voice-level";
import { FrameStack, FxFace, LiveFace } from "./AvatarFx";
import { Field, Switch } from "./ui";

/** One avatar in one emotion: an uploaded image, or the Orb with its matching mood. */
export function AvatarView({ avatar, emotion = "neutral", size = 96, live = false, speaking = false }: { avatar: Avatar | undefined; emotion?: EmotionId; size?: number; live?: boolean; speaking?: boolean }) {
  const state = speaking ? "speaking" : "idle";
  if (!avatar) return <Character state={state} size={size} interactive={live} />;
  const face = faceFor(avatar, emotion);
  if (!face) return <Character state={state} size={size} interactive={live} mood={EMOTIONS[emotion].mood} costume={avatar.costume} />;
  const frames = live ? framesFor(avatar, face.src) : undefined; // talking frames only when it is alive and showing its own base picture
  const inner = face.fx ? (
    <FxFace src={face.src} emotion={emotion} size={size} frames={frames} />
  ) : frames ? (
    <span className="block" style={{ width: size, height: size }}>
      <FrameStack src={face.src} frames={frames} />
    </span>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- a small data URL the company uploaded
    <img src={face.src} alt="" width={size} height={size} className="object-contain" style={{ width: size, height: size }} draggable={false} />
  );
  return live ? (
    <LiveFace emotion={emotion} size={size}>
      {inner}
    </LiveFace>
  ) : (
    inner
  );
}

const ACCEPT = "image/png,.png";
type Edit = { id: string; name: string; auto: boolean; baseMood: EmotionId; image?: string; anim: Anim; emotions: Record<EmotionId, EmotionCfg> };
const editOf = (a: Avatar): Edit => ({ id: a.id, name: a.name, auto: a.auto, baseMood: a.baseMood, image: a.image, anim: a.anim ?? {}, emotions: a.emotions });
const same = (a: Edit, b: Edit) => a.name === b.name && a.auto === b.auto && a.baseMood === b.baseMood && a.image === b.image && JSON.stringify(a.anim) === JSON.stringify(b.anim) && JSON.stringify(a.emotions) === JSON.stringify(b.emotions);

/** A small on/off switch for a row (the shared Switch is a full-width card). */
export function MiniSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className="flex flex-none rounded-full">
      <span className="switch" data-on={checked} aria-hidden>
        <span />
      </span>
    </button>
  );
}

/**
 * Avatars of a company. Three steps, top to bottom: 1) create or pick one, 2) set how it looks in
 * each emotion, 3) save. Nothing is saved until "Guardar cambios".
 */
export function Avatars({ companyId, canOpenDots = false }: { companyId: string; canOpenDots?: boolean }) {
  const avatars = useAvatars(companyId);
  const [selId, setSelId] = useState("");
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null); // unsaved changes of the selected avatar
  const [pending, setPending] = useState<string | null>(null); // avatar the person tried to open with unsaved changes
  const [flash, setFlash] = useState("");
  const [error, setError] = useState("");

  const sel = avatars.find((a) => a.id === selId) ?? avatars[0];
  const draft: Edit | null = sel ? (edit && edit.id === sel.id ? edit : editOf(sel)) : null;
  const dirty = !!(sel && draft && !same(draft, editOf(sel)));
  const full = avatars.length >= MAX_AVATARS;

  function open(id: string) {
    if (id === sel?.id) return;
    if (dirty) return setPending(id);
    setSelId(id);
    setEdit(null);
    setFlash("");
    setError("");
  }

  function save(thenOpen?: string) {
    if (!sel || !draft) return;
    const r = saveAvatar(companyId, sel.id, draft);
    if (!r.ok) return setError(r.message);
    setError("");
    setEdit(null);
    setPending(null);
    if (thenOpen) {
      setSelId(thenOpen);
      setFlash("");
    } else setFlash("Guardado");
  }

  function discard(thenOpen?: string) {
    setEdit(null);
    setError("");
    setPending(null);
    if (thenOpen) setSelId(thenOpen);
  }

  const created = (id: string) => {
    setAdding(false);
    setSelId(id);
    setEdit(null);
    setFlash("");
  };

  return (
    <div className="grid gap-5">
      <section className="glass panel" aria-label="Avatares">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">Avatares</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">El avatar es la cara de tus Dots. Crea uno, decide cómo se ve cuando está contento, molesto o pensativo, y guarda. Luego lo eliges en el Dot que quieras.</p>
          </div>
          <button className="cbtn cbtn--primary glass-pill" onClick={() => setAdding((v) => !v)} aria-expanded={adding} disabled={full && !adding}>
            {adding ? "Cerrar" : "Nuevo avatar"}
          </button>
        </div>
        {full && !adding && <p className="mt-3 text-sm text-muted">Llegaste al máximo de {MAX_AVATARS} avatares. Borra uno para crear otro.</p>}
        {adding && <Create companyId={companyId} onCreated={created} />}
      </section>

      {avatars.length === 0 ? (
        !adding && (
          <section className="glass panel text-center" aria-label="Sin avatares">
            <p className="text-[15px] font-medium">Aún no tienes avatares</p>
            <p className="mt-1 text-sm text-muted">Empieza con uno del catálogo o sube la imagen de tu marca.</p>
            <button className="cbtn cbtn--primary glass-pill mt-4" onClick={() => setAdding(true)}>
              Crear el primero
            </button>
          </section>
        )
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav className="glass panel !p-3 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto" aria-label="Mis avatares">
            <p className="px-2 pb-2 text-xs font-medium uppercase tracking-wide text-subtle">
              Mis avatares · {avatars.length}/{MAX_AVATARS}
            </p>
            <ul className="grid gap-1.5">
              {avatars.map((a) => (
                <li key={a.id}>
                  <button
                    onClick={() => open(a.id)}
                    aria-current={sel?.id === a.id ? "true" : undefined}
                    className="flex w-full items-center gap-3 rounded-2xl border border-transparent px-2 py-2 text-left transition hover:bg-[var(--glass-strong)] aria-[current=true]:border-[var(--accent)] aria-[current=true]:bg-[var(--glass-strong)]"
                  >
                    <AvatarView avatar={a} size={44} />
                    <span className="min-w-0">
                      <span className="block truncate text-[14.5px] font-medium">{a.name}</span>
                      <span className="block text-xs text-subtle">{a.source === "subido" ? "Imagen propia" : "Catálogo"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          {sel && draft && (
            <Editor
              key={sel.id}
              companyId={companyId}
              saved={sel}
              draft={draft}
              dirty={dirty}
              flash={flash}
              error={error}
              onChange={(e) => (setEdit(e), setFlash(""), setError(""))}
              onPatch={(fn) => (setEdit((prev) => fn(prev && prev.id === sel.id ? prev : editOf(sel))), setFlash(""), setError(""))}
              onSave={() => save()}
              onDiscard={() => discard()}
              onDeleted={() => (setSelId(""), setEdit(null))}
              onOpenDots={canOpenDots ? () => goToPanel({ s: "dots" }) : undefined}
              pending={pending ? avatars.find((a) => a.id === pending)?.name : undefined}
              onPending={{ save: () => save(pending ?? undefined), discard: () => discard(pending ?? undefined), stay: () => setPending(null) }}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** "What face does your picture have?" so a laughing character is never shown as sad. */
function MoodPick({ value, onChange }: { value: EmotionId; onChange: (e: EmotionId) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">¿Qué cara tiene tu personaje en la imagen?</p>
      <div role="radiogroup" aria-label="Expresión de la imagen" className="flex flex-wrap gap-2">
        {EMOTION_IDS.map((e) => (
          <button key={e} type="button" role="radio" aria-checked={value === e} onClick={() => onChange(e)} className="rounded-full border border-line bg-[var(--glass-solid)] px-3.5 py-1.5 text-sm transition hover:bg-[var(--glass-strong)] aria-checked:border-[var(--accent)] aria-checked:font-medium aria-checked:shadow-[0_0_0_1px_var(--accent)]">
            {EMOTIONS[e].label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Step 1: where the avatar comes from. */
function Create({ companyId, onCreated }: { companyId: string; onCreated: (id: string) => void }) {
  const [tab, setTab] = useState<"catalogo" | "subir">("catalogo");
  const [name, setName] = useState("");
  const [mood, setMood] = useState<EmotionId>("neutral");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    const img = await imageFromFile(file);
    if (!img.ok) setError(img.message);
    else {
      const r = addUploaded(companyId, name.trim() || file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "Mi avatar", img.data, mood);
      if (r.ok) return onCreated(r.data.id);
      setError(r.message);
    }
    setBusy(false);
  }

  return (
    <div className="mt-5 rounded-2xl border border-line p-4">
      <div role="tablist" aria-label="Origen del avatar" className="flex gap-1 rounded-full border border-line bg-[var(--glass-solid)] p-1 sm:w-fit">
        {([["catalogo", "Elegir del catálogo"], ["subir", "Subir mi imagen"]] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => (setTab(id), setError(""))} className="rounded-full px-4 py-1.5 text-sm transition aria-selected:bg-[var(--ink)] aria-selected:text-[var(--ink-fg)]">
            {label}
          </button>
        ))}
      </div>

      {tab === "catalogo" ? (
        <>
          <p className="mt-3 text-sm text-muted">Toca uno para copiarlo a tu empresa. Después puedes cambiarle el nombre y las emociones.</p>
          <ul className="mt-3 flex flex-wrap gap-3">
            {COSTUMES.map((c) => (
              <li key={c.id}>
                <button
                  className="flex w-[104px] flex-col items-center gap-2 rounded-2xl border border-line bg-[var(--glass-solid)] px-3 py-3 text-sm transition hover:bg-[var(--glass-strong)]"
                  onClick={() => {
                    const r = addFromCatalog(companyId, c.id);
                    if (r.ok) onCreated(r.data.id);
                    else setError(r.message);
                  }}
                >
                  <span className="size-12 rounded-full border border-black/10" style={{ background: c.swatch }} aria-hidden />
                  {c.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="mt-3 grid max-w-xl gap-3">
          <p className="text-sm text-muted">Solo PNG, mejor con fondo transparente. La reducimos para guardarla y el sistema la adapta sola a cada emoción.</p>
          <Field label="Nombre del avatar (opcional)">{({ id }) => <input id={id} className="input !py-2.5" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Por ejemplo, Mascota Acme" />}</Field>
          <MoodPick value={mood} onChange={setMood} />
          <label className={`cbtn cbtn--primary glass-pill w-fit cursor-pointer ${busy ? "pointer-events-none opacity-50" : ""}`}>
            {busy ? "Subiendo…" : "Elegir imagen"}
            <input type="file" accept={ACCEPT} className="sr-only" disabled={busy} onChange={(e) => (void upload(e.target.files?.[0]), (e.target.value = ""))} />
          </label>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-[var(--danger,#e11d48)]">
          {error}
        </p>
      )}
    </div>
  );
}

/** Steps 2 and 3: the faces of one avatar, and the save bar. */
function Editor({
  companyId,
  saved,
  draft,
  dirty,
  flash,
  error,
  onChange,
  onPatch,
  onSave,
  onDiscard,
  onDeleted,
  onOpenDots,
  pending,
  onPending,
}: {
  companyId: string;
  saved: Avatar;
  draft: Edit;
  dirty: boolean;
  flash: string;
  error: string;
  onChange: (e: Edit) => void;
  onPatch: (fn: (cur: Edit) => Edit) => void;
  onSave: () => void;
  onDiscard: () => void;
  onDeleted: () => void;
  onOpenDots?: () => void;
  pending?: string;
  onPending: { save: () => void; discard: () => void; stay: () => void };
}) {
  const [msg, setMsg] = useState("");
  const [forced, setForced] = useState<EmotionId | null>(null);
  const [talking, setTalking] = useState(false);
  // "Hablar" moves the avatar as if it were speaking, for a few seconds, so its motion can be judged
  useEffect(() => {
    if (!talking) return;
    const env = startTalkingEnvelope();
    const beat = setInterval(() => env.pulse(), 230);
    const end = setTimeout(() => setTalking(false), 3500);
    return () => {
      clearInterval(beat);
      clearTimeout(end);
      env.stop();
    };
  }, [talking]);
  const [asking, setAsking] = useState(false);
  const [upError, setUpError] = useState("");
  const [busy, setBusy] = useState<EmotionId | null>(null); // the emotion being drawn by the AI
  const [genErr, setGenErr] = useState("");
  const [busyF, setBusyF] = useState<FrameId | null>(null); // the talking frame being drawn
  const [frameErr, setFrameErr] = useState("");
  const stop = useRef(false);
  const view: Avatar = { ...saved, name: draft.name, auto: draft.auto, baseMood: draft.baseMood, ...(draft.image ? { image: draft.image } : {}), anim: draft.anim, emotions: draft.emotions }; // the preview shows unsaved changes too
  const shown: EmotionId = forced ?? detectEmotion(view, msg);
  const missing = saved.source === "subido" ? EMOTION_IDS.filter((e) => draft.emotions[e].enabled && !emotionReady(view, e)) : [];
  const nameOk = draft.name.replace(/\s+/g, " ").trim().length >= 2;
  const setE = (e: EmotionId, patch: Partial<EmotionCfg>, clearImage = false) => {
    const next = { ...draft.emotions[e], ...patch };
    if (clearImage) delete next.image;
    onChange({ ...draft, emotions: { ...draft.emotions, [e]: next } });
  };

  async function replaceBase(file: File | undefined) {
    if (!file) return;
    setUpError("");
    const img = await imageFromFile(file);
    if (!img.ok) return setUpError(img.message);
    onChange({ ...draft, image: img.data, anim: {} }); // the talking frames came from the old picture
  }

  /** Draws the same character with each of these expressions, one after another (each is a paid generation). */
  async function generate(list: EmotionId[]) {
    const base = draft.image;
    if (!base || busy || busyF) return;
    setGenErr("");
    stop.current = false;
    for (const e of list) {
      if (stop.current) break;
      setBusy(e);
      const r = await generateEmotionImage(base, draft.baseMood, e);
      if (!r.ok) {
        setGenErr(`${EMOTIONS[e].label}: ${r.message}`);
        break;
      }
      onPatch((cur) => ({ ...cur, emotions: { ...cur.emotions, [e]: { ...cur.emotions[e], image: r.data } } }));
    }
    setBusy(null);
  }

  /** Draws the talking frames (mouth closed, open, round, eyes closed) one after another; each is a paid generation. */
  async function generateFrames(list: FrameId[]) {
    const base = draft.image;
    if (!base || busy || busyF) return;
    setFrameErr("");
    stop.current = false;
    for (const f of list) {
      if (stop.current) break;
      setBusyF(f);
      const r = await generateFrameImage(base, draft.baseMood, f);
      if (!r.ok) {
        setFrameErr(`${FRAMES[f].label}: ${r.message}`);
        break;
      }
      onPatch((cur) => ({ ...cur, anim: { ...cur.anim, [f]: r.data } }));
    }
    setBusyF(null);
  }

  async function uploadEmotion(e: EmotionId, file: File | undefined) {
    if (!file) return;
    setUpError("");
    const img = await imageFromFile(file);
    if (!img.ok) return setUpError(img.message);
    setE(e, { image: img.data });
  }

  return (
    <section className="glass panel grid gap-6" aria-label={`Editar ${saved.name}`}>
      {pending && (
        <div role="alertdialog" aria-label="Cambios sin guardar" className="rounded-2xl border border-[var(--accent)] p-4">
          <p className="text-sm font-medium">Tienes cambios sin guardar en {saved.name}. ¿Qué hacemos antes de abrir {pending}?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="cbtn cbtn--primary glass-pill !h-9 !px-4 !text-sm" onClick={onPending.save} disabled={!nameOk}>
              Guardar y abrir
            </button>
            <button className="cbtn !h-9 !px-4 !text-sm" onClick={onPending.discard}>
              Descartar cambios
            </button>
            <button className="cbtn !h-9 !px-4 !text-sm" onClick={onPending.stay}>
              Seguir editando
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        {saved.source === "subido" && (
          <div className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2">
            {draft.image && (
              // eslint-disable-next-line @next/next/no-img-element -- a small data URL the company uploaded
              <img src={draft.image} alt="Imagen base" className="size-12 rounded-xl object-contain" />
            )}
            <label className="cbtn !h-9 !px-4 !text-sm cursor-pointer" data-tip="Reemplaza la imagen base por otra PNG; se aplica al guardar" data-tip-pos="top">
              Cambiar imagen
              <input type="file" accept={ACCEPT} className="sr-only" onChange={(ev) => (void replaceBase(ev.target.files?.[0]), (ev.target.value = ""))} />
            </label>
          </div>
        )}
        <div className="min-w-[220px] flex-1">
          <Field label="Nombre">{({ id }) => <input id={id} className="input !py-2.5" maxLength={40} value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} />}</Field>
        </div>
        {onOpenDots && (
          <button className="cbtn !h-10 !px-4 !text-sm" onClick={onOpenDots} data-tip="Elige este avatar dentro de un Dot" data-tip-pos="top">
            Usarlo en un Dot
          </button>
        )}
        {asking ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Los Dots que lo usan quedarán sin avatar.</span>
            <button className="cbtn !h-10 !px-4 !text-sm" onClick={() => (removeAvatar(companyId, saved.id), onDeleted())}>
              Sí, borrar
            </button>
            <button className="cbtn !h-10 !px-4 !text-sm" onClick={() => setAsking(false)}>
              Cancelar
            </button>
          </span>
        ) : (
          <button className="cbtn !h-10 !px-4 !text-sm" onClick={() => setAsking(true)}>
            Borrar avatar
          </button>
        )}
      </div>

      {upError && (
        <p role="alert" className="-mt-3 text-sm text-[var(--danger,#e11d48)]">
          {upError}
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[260px_minmax(0,1fr)]">
        <div className="grid content-start justify-items-center gap-3 self-start rounded-2xl border border-line p-4 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:overflow-y-auto">
          <h3 className="text-sm font-semibold">Así se ve</h3>
          <AvatarView avatar={view} emotion={shown} size={132} live speaking={talking} />
          <p className="text-sm font-medium" role="status">
            {EMOTIONS[shown].label}
          </p>
          <button type="button" className="cbtn !h-8 !px-3.5 !text-[13px]" aria-pressed={talking} onClick={() => setTalking((v) => !v)} data-tip="Mira cómo se mueve cuando habla; sigue el cursor y respira" data-tip-pos="top">
            {talking ? "Hablando…" : "Hacerlo hablar"}
          </button>
          <Field label="Escribe como un cliente" hint="Verás qué cara pone según lo que diga.">
            {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2" value={msg} onChange={(e) => (setMsg(e.target.value), setForced(null))} placeholder="Gracias, es urgente…" />}
          </Field>
          <div className="w-full">
            <p className="mb-1.5 text-center text-xs text-subtle">o míralo en una emoción</p>
            <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Ver una emoción">
              {EMOTION_IDS.filter((e) => draft.emotions[e].enabled).map((e) => (
                <button key={e} aria-pressed={forced === e} onClick={() => setForced(forced === e ? null : e)} className="rounded-full border border-line px-2.5 py-1 text-xs transition hover:bg-[var(--glass-strong)] aria-pressed:border-[var(--accent)] aria-pressed:font-medium">
                  {EMOTIONS[e].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid content-start gap-3">
          {saved.source === "subido" && (
            <div className="rounded-2xl border border-line px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1">
                  <h3 className="text-[15px] font-semibold">
                    Animación al hablar{" "}
                    <button type="button" aria-label="Cómo funciona" className="inline-grid size-5 place-items-center rounded-full border border-line align-middle text-[11px] font-normal text-muted" data-tip="La IA dibuja a tu mismo personaje con la boca cerrada, abierta, en O y con los ojos cerrados. Al hablar, el avatar cambia de cuadro con el volumen y la vocal de la voz real, y parpadea. Son hasta 4 generaciones de imagen (tienen costo). Si no los generas, solo respira, gira y rebota con la voz." data-tip-pos="bottom">
                      i
                    </button>
                  </h3>
                  <p className="text-[13px] text-muted">{FRAME_IDS.every((f) => draft.anim[f]) ? "Listo: mueve la boca con la voz y parpadea." : "Hoy solo respira y rebota. Con la IA mueve la boca con la voz."}</p>
                </div>
                {busyF ? (
                  <button className="cbtn !h-9 !px-4 !text-sm" onClick={() => (stop.current = true)}>
                    Detener
                  </button>
                ) : (
                  FRAME_IDS.some((f) => !draft.anim[f]) && (
                    <button className="cbtn cbtn--primary glass-pill !h-9 !px-4 !text-sm" disabled={!!busy} onClick={() => void generateFrames(FRAME_IDS.filter((f) => !draft.anim[f]))}>
                      {FRAME_IDS.some((f) => draft.anim[f]) ? `Generar los ${FRAME_IDS.filter((f) => !draft.anim[f]).length} que faltan` : "Dar vida con IA"}
                    </button>
                  )
                )}
              </div>
              <ul className="mt-3 grid grid-cols-4 gap-2">
                {FRAME_IDS.map((f) => (
                  <li key={f} className="grid justify-items-center gap-1 text-center">
                    <span className="grid size-14 place-items-center overflow-hidden rounded-xl border border-dashed border-line" style={draft.anim[f] ? { borderStyle: "solid" } : undefined}>
                      {draft.anim[f] ? (
                        // eslint-disable-next-line @next/next/no-img-element -- a small data URL generated for this avatar
                        <img src={draft.anim[f]} alt={FRAMES[f].label} className="size-full object-contain" />
                      ) : (
                        <span className="text-[11px] text-subtle">{busyF === f ? "…" : "—"}</span>
                      )}
                    </span>
                    <span className="text-[12px] leading-tight">{FRAMES[f].label}</span>
                    {!busyF && !busy && (
                      <button type="button" className="text-[12px] text-muted underline-offset-2 hover:underline" onClick={() => void generateFrames([f])}>
                        {draft.anim[f] ? "Rehacer" : "Hacer"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {frameErr && (
                <p role="alert" className="mt-2 text-sm text-[var(--danger,#e11d48)]">
                  {frameErr}
                </p>
              )}
            </div>
          )}
          <div>
            <h3 className="text-[15px] font-semibold">Emociones</h3>
            <p className="mt-1 text-sm text-muted">Activa las que quieras. Cuando el cliente escribe alguna de sus palabras, el avatar cambia de cara. Si ninguna coincide, se ve neutral.</p>
          </div>
          {saved.source === "subido" && <MoodPick value={draft.baseMood} onChange={(m) => onChange({ ...draft, baseMood: m })} />}
          {saved.source === "subido" && (missing.length > 0 || busy || genErr) && (
            <div role="note" className="rounded-2xl border border-[#f59e0b] bg-[rgba(245,158,11,0.08)] px-4 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="min-w-0 flex-1">
                  {busy ? (
                    <>Dibujando la cara <b>{EMOTIONS[busy].label.toLowerCase()}</b>…</>
                  ) : (
                    <>
                      Faltan <b>{missing.length}</b> {missing.length === 1 ? "cara" : "caras"}: {missing.map((m) => EMOTIONS[m].label.toLowerCase()).join(", ")}. Mientras tanto el avatar se queda en neutral.
                    </>
                  )}{" "}
                  <button type="button" aria-label="Cómo funciona" className="inline-grid size-5 place-items-center rounded-full border border-line align-middle text-[11px] text-muted" data-tip={`Tu imagen tiene cara de ${EMOTIONS[draft.baseMood].label.toLowerCase()}, por eso no la usamos en las otras: se vería raro. Puedes subir una imagen por emoción o dejar que la IA redibuje a tu personaje con otra expresión (cambia solo la cara). Cada cara es una generación de imagen y tiene costo; revisa que se parezca antes de guardar.`} data-tip-pos="bottom">
                    i
                  </button>
                </p>
                {busy ? (
                  <button className="cbtn !h-9 !px-4 !text-sm" onClick={() => (stop.current = true)}>
                    Detener
                  </button>
                ) : (
                  <button className="cbtn cbtn--primary glass-pill !h-9 !px-4 !text-sm" disabled={missing.length === 0} onClick={() => void generate(missing)}>
                    Generar con IA
                  </button>
                )}
              </div>
              {genErr && (
                <p role="alert" className="mt-2 text-[var(--danger,#e11d48)]">
                  {genErr}
                </p>
              )}
            </div>
          )}
          {saved.source === "subido" && (
            <Switch
              checked={draft.auto}
              onChange={(v) => onChange({ ...draft, auto: v })}
              label="Adaptar mi imagen a cada emoción"
              hint="Solo si tu imagen tiene cara neutral: el sistema cambia el color y el movimiento y añade detalles (brillos, una lágrima…). No cambia la cara del personaje."
            />
          )}
          {saved.source === "catalogo" && <p className="rounded-2xl border border-line px-4 py-3 text-sm text-muted">Este avatar del catálogo solo tiene tres caras: feliz, molesto/triste y neutral. Para dar una imagen distinta a cada emoción, sube la tuya con &ldquo;Nuevo avatar&rdquo;.</p>}
          <ul className="grid gap-2">
            {EMOTION_IDS.map((e) => {
              const c = draft.emotions[e];
              return (
                <li key={e} className="rounded-2xl border border-line px-4 py-3" data-off={!c.enabled || undefined}>
                  <div className="flex flex-wrap items-center gap-3">
                    <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setForced(e)} aria-label={`Ver ${EMOTIONS[e].label}`}>
                      <AvatarView avatar={view} emotion={e} size={40} />
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold">{EMOTIONS[e].label}</span>
                        <span className="block text-[13px] text-muted">{EMOTIONS[e].hint}</span>
                        {saved.source === "subido" && c.enabled && (
                          <span className="mt-1 inline-block rounded-full border border-line px-2 py-0.5 text-[11.5px]" data-state={c.image ? "own" : e === draft.baseMood ? "base" : emotionReady(view, e) ? "auto" : "missing"} style={!c.image && !emotionReady(view, e) ? { borderColor: "#f59e0b" } : undefined}>
                            {c.image ? "Usa tu imagen" : e === draft.baseMood || e === "neutral" ? "Usa tu imagen base" : emotionReady(view, e) ? "Adaptada automáticamente" : "Falta una imagen"}
                          </span>
                        )}
                      </span>
                    </button>
                    {e === "neutral" ? <span className="text-sm text-muted">Siempre activa</span> : <MiniSwitch checked={c.enabled} onChange={(v) => setE(e, { enabled: v })} label={`Usar ${EMOTIONS[e].label}`} />}
                  </div>
                  {c.enabled && e !== "neutral" && (
                    <div className="mt-3">
                      <Field label="Palabras que la activan" hint="Separadas por comas. No importan mayúsculas ni tildes.">
                        {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2" maxLength={300} value={c.triggers} onChange={(ev) => setE(e, { triggers: ev.target.value })} />}
                      </Field>
                    </div>
                  )}
                  {c.enabled && saved.source === "subido" && (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {c.image && (
                        // eslint-disable-next-line @next/next/no-img-element -- a small data URL the company uploaded
                        <img src={c.image} alt="" className="size-12 rounded-xl border border-line object-contain" />
                      )}
                      <label className="cbtn !h-9 !px-4 !text-sm cursor-pointer">
                        {c.image ? "Cambiar imagen" : "Usar mi propia imagen (opcional)"}
                        <input type="file" accept={ACCEPT} className="sr-only" onChange={(ev) => (void uploadEmotion(e, ev.target.files?.[0]), (ev.target.value = ""))} />
                      </label>
                      {e !== draft.baseMood && (
                        <button className="cbtn !h-9 !px-4 !text-sm" disabled={!!busy} onClick={() => void generate([e])}>
                          {busy === e ? "Dibujando…" : c.image ? "Volver a generar con IA" : "Generar con IA"}
                        </button>
                      )}
                      {c.image ? (
                        <button className="cbtn !h-9 !px-4 !text-sm" onClick={() => setE(e, {}, true)}>
                          Quitar
                        </button>
                      ) : (
                        <span className="text-[13px] text-muted">{draft.auto ? "Si no subes una, se adapta sola." : "Sin imagen propia usa la imagen base."}</span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* A small floating pill: calm when everything is saved, and it grows the buttons only when there is something to save */}
      <div className="pointer-events-none sticky bottom-4 z-10 flex justify-center">
        <div
          role="group"
          aria-label="Guardar"
          className="pointer-events-auto flex max-w-full items-center gap-3 rounded-full border border-[var(--glass-border)] bg-[var(--glass-strong)] py-1.5 pl-4 pr-1.5 shadow-[0_18px_40px_-16px_rgba(10,20,48,0.5),inset_0_1px_0_var(--glass-edge)] backdrop-blur-2xl transition-all"
        >
          <span aria-hidden className="size-2 flex-none rounded-full transition-colors" style={{ background: error ? "#e11d48" : dirty ? "#f59e0b" : "#22c55e", boxShadow: `0 0 0 4px ${error ? "rgba(225,29,72,.16)" : dirty ? "rgba(245,158,11,.18)" : "rgba(34,197,94,.16)"}` }} />
          <p className={`min-w-0 text-sm ${dirty || error ? "font-medium" : "text-muted"} ${dirty ? "" : "pr-3"}`} role="status">
            {error || (dirty ? (nameOk ? "Cambios sin guardar" : "Ponle un nombre de al menos 2 letras") : flash || "Todo guardado")}
          </p>
          {dirty && (
            <>
              <button className="rounded-full px-3 py-2 text-sm text-muted transition hover:text-[var(--fg)]" onClick={onDiscard}>
                Descartar
              </button>
              <button className="cbtn cbtn--primary glass-pill !h-10 !px-5" onClick={onSave} disabled={!nameOk}>
                Guardar
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
