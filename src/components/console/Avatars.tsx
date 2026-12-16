"use client";

import { useEffect, useRef, useState } from "react";
import { goToPanel, onPanelGo } from "@/lib/panel-nav";
import { COSTUMES } from "@/lib/costumes";
import { addFromCatalog, addUploaded, detectEmotion, EMOTION_IDS, EMOTIONS, emotionReady, faceFor, FRAME_IDS, FRAMES, framesFor, generateEmotionImage, generateFrameImage, imageFromFile, MAX_AVATARS, removeAvatar, saveAvatar, useAvatars, type Anim, type Avatar, type EmotionCfg, type EmotionId, type FrameId } from "@/lib/avatars";
import { useDots } from "@/lib/dots";
import { Character } from "../character/Character";
import { startTalkingEnvelope } from "@/lib/voice-level";
import { FrameStack, FxFace, LiveFace } from "./AvatarFx";
import { ConfirmDialog, Crumbs, DangerBtn, Field, Switch } from "./ui";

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
  const dots = useDots(companyId);
  const [mode, setMode] = useState<string | null>(null); // null = the list, "new" = creating, else the id being edited
  const [edit, setEdit] = useState<Edit | null>(null); // unsaved changes of the open avatar
  const [flash, setFlash] = useState("");
  const [error, setError] = useState("");
  const [askLeave, setAskLeave] = useState(false);
  useEffect(() => onPanelGo("avatares", () => (setMode(null), setEdit(null), setAskLeave(false))), []); // tapping "Avatares" in the sidebar goes back to the list

  const sel = mode && mode !== "new" ? avatars.find((a) => a.id === mode) : undefined;
  const draft: Edit | null = sel ? (edit && edit.id === sel.id ? edit : editOf(sel)) : null;
  const dirty = !!(sel && draft && !same(draft, editOf(sel)));

  const goList = () => (setMode(null), setEdit(null), setFlash(""), setError(""), setAskLeave(false));
  const back = () => (dirty ? setAskLeave(true) : goList());
  const openAvatar = (id: string) => (setMode(id), setEdit(null), setFlash(""), setError(""));

  function save() {
    if (!sel || !draft) return;
    const r = saveAvatar(companyId, sel.id, draft);
    if (!r.ok) return setError(r.message);
    setError("");
    setEdit(null);
    setFlash("Guardado.");
  }

  if (mode === "new") {
    return (
      <div className="dted" aria-label="Nuevo avatar">
        <header className="dted__head">
          <div className="dted__crumbs">
            <button type="button" className="dted__back" onClick={goList}>
              ← Volver a Avatares
            </button>
            <Crumbs items={[{ label: "Inicio", onClick: () => goToPanel({ s: "resumen" }) }, { label: "Avatares", onClick: goList }, { label: "Nuevo avatar" }]} />
          </div>
          <h2 className="dted__title">Nuevo avatar</h2>
        </header>
        <div className="dted__main avnew">
          <Create companyId={companyId} onCreated={openAvatar} />
        </div>
      </div>
    );
  }

  if (sel && draft) {
    return (
      <>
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
          onSave={save}
          onDiscard={() => (setEdit(null), setError(""))}
          onDeleted={goList}
          onOpenDots={canOpenDots ? () => goToPanel({ s: "dots" }) : undefined}
          onBack={back}
        />
        {askLeave && (
          <ConfirmDialog
            title="¿Salir sin guardar?"
            effects={[`Los cambios que hiciste en «${sel.name}» se pierden.`]}
            reversible="No se pueden recuperar. Si quieres conservarlos, vuelve y pulsa «Guardar cambios»."
            confirmLabel="Salir sin guardar"
            onCancel={() => setAskLeave(false)}
            onConfirm={goList}
          />
        )}
      </>
    );
  }

  return (
    <section className="dtlist" aria-label="Avatares">
      <header className="dthead">
        <div className="min-w-0 flex-1">
          <p className="dthead__sub">La cara de tus Dots. Crea uno, decide cómo se ve en cada emoción y guarda; luego lo eliges en el Dot que quieras.</p>
        </div>
        <span className="dthead__count tabular-nums" aria-label={`${avatars.length} de ${MAX_AVATARS} avatares`}>
          {avatars.length}/{MAX_AVATARS}
        </span>
        <button type="button" className="cbtn cbtn--primary glass-pill" onClick={() => setMode("new")} disabled={avatars.length >= MAX_AVATARS}>
          + Nuevo avatar
        </button>
      </header>
      <ul className="dtgrid avgrid">
        {avatars.map((a) => {
          const used = dots.filter((d) => d.avatarId === a.id).length;
          const faces = EMOTION_IDS.filter((e) => a.emotions[e].enabled).length;
          return (
            <li key={a.id} className="dtcard">
              <button type="button" className="dtcard__main" onClick={() => openAvatar(a.id)} aria-label={`Editar ${a.name}`}>
                <span className="dtcard__stage avcard__stage">
                  <AvatarView avatar={a} size={84} />
                </span>
                <span className="dtcard__body">
                  <span className="dtcard__name">{a.name}</span>
                  <span className="dtcard__meta">{a.source === "subido" ? "Imagen propia" : "Del catálogo"}</span>
                  <span className="dtcard__chips">
                    <span>{faces} {faces === 1 ? "emoción" : "emociones"}</span>
                    {a.anim && Object.keys(a.anim).length > 0 && <span>Animado</span>}
                  </span>
                </span>
              </button>
              <div className="dtcard__foot">
                <span className="dtcard__state" data-on={used > 0}>
                  <i aria-hidden />
                  {used > 0 ? `En ${used} ${used === 1 ? "Dot" : "Dots"}` : "Sin usar"}
                </span>
              </div>
            </li>
          );
        })}
        {avatars.length < MAX_AVATARS && (
          <li>
            <button type="button" className="dtnew" onClick={() => setMode("new")}>
              <span className="dtnew__plus" aria-hidden>+</span>
              <b>{avatars.length === 0 ? "Crea tu primer avatar" : "Nuevo avatar"}</b>
              <small>{avatars.length === 0 ? "Elige uno del catálogo o sube la imagen de tu marca." : "Del catálogo o con la imagen de tu marca."}</small>
            </button>
          </li>
        )}
      </ul>
    </section>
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
  onBack,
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
  onBack: () => void;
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
  const [tab, setTab] = useState<"emociones" | "cara" | "animacion">("emociones");
  const [openE, setOpenE] = useState<EmotionId | null>(null);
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

  const tabs = [["emociones", "Emociones"], ...(saved.source === "subido" ? ([["cara", "Imagen"], ["animacion", "Animación"]] as const) : [])] as const;
  const title = draft.name.trim() || saved.name;

  return (
    <div className="dted" aria-label={`Editar ${saved.name}`}>
      <header className="dted__head">
        <div className="dted__crumbs">
          <button type="button" className="dted__back" onClick={onBack}>
            ← Volver a Avatares
          </button>
          <Crumbs items={[{ label: "Inicio", onClick: () => goToPanel({ s: "resumen" }) }, { label: "Avatares", onClick: onBack }, { label: title }]} />
        </div>
        <h2 className="dted__title">{title}</h2>
        {tabs.length > 1 && (
          <div role="tablist" aria-label="Qué editar" className="ktabs">
            {tabs.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} className="ktab" onClick={() => setTab(id)}>
                {label}
                {id === "emociones" && missing.length > 0 && <i className="avtabs__dot" aria-label={`faltan ${missing.length} caras`} />}
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="dted__cols">
        <div className="dted__main">
          <div className="dtsec avdetail">
            <div className="avname">
              <div className="min-w-[150px] flex-1">
                <Field label="Nombre">{({ id }) => <input id={id} className="input !py-2.5" maxLength={40} value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} />}</Field>
              </div>
              {onOpenDots && (
                <button type="button" className="cbtn" onClick={onOpenDots} data-tip="Elige este avatar dentro de un Dot" data-tip-pos="top">
                  Usarlo en un Dot
                </button>
              )}
            </div>
      {upError && (
        <p role="alert" className="-mt-3 text-sm text-[var(--danger,#e11d48)]">
          {upError}
        </p>
      )}
        <div className="grid content-start gap-3">
          {tab === "animacion" && saved.source === "subido" && (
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
          {tab === "emociones" && (<>
          <div>
            <h3 className="text-[15px] font-semibold">Emociones</h3>
            <p className="mt-1 text-sm text-muted">Activa las que quieras. Si ninguna coincide con lo que escribe el cliente, se ve neutral.</p>
          </div>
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
          {saved.source === "catalogo" && <p className="rounded-xl bg-[color-mix(in_oklab,var(--fg)_5%,transparent)] px-3 py-2 text-[13px] text-muted">Catálogo: 3 caras (feliz, molesto/triste, neutral). Sube tu imagen para tener una por emoción.</p>}
          <ul className="grid gap-2">
            {EMOTION_IDS.map((e) => {
              const c = draft.emotions[e];
              return (
                <li key={e} className="rounded-2xl border border-line px-4 py-3" data-off={!c.enabled || undefined}>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => (setForced(e), c.enabled && setOpenE(openE === e ? null : e))} aria-expanded={c.enabled ? openE === e : undefined} aria-label={`Ver ${EMOTIONS[e].label}`}>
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
                      {c.enabled && (e !== "neutral" || saved.source === "subido") && <span className="avchev" data-open={openE === e || undefined} aria-hidden>›</span>}
                    </button>
                    {e === "neutral" ? <span className="text-sm text-muted">Siempre activa</span> : <MiniSwitch checked={c.enabled} onChange={(v) => setE(e, { enabled: v })} label={`Usar ${EMOTIONS[e].label}`} />}
                  </div>
                  {c.enabled && openE === e && e !== "neutral" && (
                    <div className="mt-3">
                      <Field label="Palabras que la activan" hint="Separadas por comas. No importan mayúsculas ni tildes.">
                        {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2" maxLength={300} value={c.triggers} onChange={(ev) => setE(e, { triggers: ev.target.value })} />}
                      </Field>
                    </div>
                  )}
                  {c.enabled && openE === e && saved.source === "subido" && (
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
          </>)}
          {tab === "cara" && saved.source === "subido" && (
            <div className="grid gap-4">
        {saved.source === "subido" && (
          <div className="flex items-center gap-3 rounded-2xl border border-line px-3 py-3">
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
              <MoodPick value={draft.baseMood} onChange={(m) => onChange({ ...draft, baseMood: m })} />
          {saved.source === "subido" && (
            <Switch
              checked={draft.auto}
              onChange={(v) => onChange({ ...draft, auto: v })}
              label="Adaptar mi imagen a cada emoción"
              hint="Solo si tu imagen tiene cara neutral: el sistema cambia el color y el movimiento y añade detalles (brillos, una lágrima…). No cambia la cara del personaje."
            />
          )}
            </div>
          )}
        </div>
          </div>
        </div>

        <aside className="dted__side">
          <section className="dtprev avprev" aria-label="Vista previa">
            <h2>Vista previa</h2>
            <div className="avstage__box">
                    <AvatarView avatar={view} emotion={shown} size={220} live speaking={talking} />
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
          </section>
        </aside>
      </div>

      <footer className="dted__foot">
        <p role={error ? "alert" : "status"} className="dted__msg" data-error={!!error || undefined}>
          {error || (dirty ? (nameOk ? "Tienes cambios sin guardar." : "Ponle un nombre de al menos 2 letras.") : flash || "Todo guardado.")}
        </p>
        <DangerBtn className="!h-10 !px-4 !text-sm" onClick={() => setAsking(true)}>
          Borrar avatar
        </DangerBtn>
        {dirty && (
          <button type="button" className="cbtn !h-10 !px-4 !text-sm" onClick={onDiscard}>
            Descartar
          </button>
        )}
        <button type="button" className="cbtn cbtn--primary glass-pill !h-10 !px-6" onClick={onSave} disabled={!dirty || !nameOk}>
          Guardar cambios
        </button>
      </footer>
      {asking && (
          <ConfirmDialog
            title={`¿Borrar el avatar «${saved.name}»?`}
            effects={["Los Dots que lo usan se quedan sin avatar y muestran el personaje de Maker.", "Se borran sus imágenes y las caras de cada emoción."]}
            reversible="No se puede deshacer. Para recuperarlo tendrías que subir o elegir el avatar otra vez."
            confirmLabel="Borrar avatar"
            onCancel={() => setAsking(false)}
            onConfirm={() => (removeAvatar(companyId, saved.id), onDeleted())}
          />
        )}
    </div>
  );
}
