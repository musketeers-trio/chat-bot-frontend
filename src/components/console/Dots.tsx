"use client";

import { useEffect, useRef, useState } from "react";
import { goToPanel, onPanelGo } from "@/lib/panel-nav";
import { toggleSkill, usableSkillIds } from "@/lib/dot-skills";
import { listSkills, type Skill } from "@/lib/skills";
import { EMOTIONS, useAvatars, type EmotionId } from "@/lib/avatars";
import { mockDotReply } from "@/lib/dot-mock";
import { playReply } from "@/lib/dot-player";
import { EMOTION_INSTRUCTION, SAMPLE_REPLY } from "@/lib/emotion-tags";
import { cleanOrigin, createDot, DOT_COLORS, EMPTY_DRAFT, embedSnippet, MAX_DOTS, MAX_ORIGINS, originAllowed, removeDot, setDotActive, updateDot, useDots, type Dot, type DotDraft, type DotPosition } from "@/lib/dots";
import { AvatarView, MiniSwitch } from "./Avatars";
import { ConfirmDialog, Crumbs, DangerBtn, Field, Switch } from "./ui";

type Scope = { id: string; name: string };

const draftOf = (d: Dot): DotDraft => ({ name: d.name, platform: d.platform, origins: d.origins, avatarId: d.avatarId, greeting: d.greeting, instructions: d.instructions, color: d.color, position: d.position, emotions: d.emotions, voice: d.voice, startOpen: d.startOpen, skillIds: d.skillIds });

/** The company's Dots: helpers it embeds in its own platforms. Scoped to the company id. */
export function Dots({ company, canOpenAvatars = false }: { company: Scope; canOpenAvatars?: boolean }) {
  const dots = useDots(company.id);
  const avatars = useAvatars(company.id);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const current = editing && editing !== "new" ? dots.find((d) => d.id === editing) : undefined;
  useEffect(() => onPanelGo("dots", () => setEditing(null)), []); // tapping "Dots" in the sidebar goes back to the list

  if (editing && (editing === "new" || current)) {
    return <Editor key={editing} company={company} dot={current} onDone={() => setEditing(null)} canOpenAvatars={canOpenAvatars} />;
  }

  return (
    <section className="dtlist" aria-label="Dots">
      <header className="dthead">
        <div className="min-w-0 flex-1">
          <p className="dthead__sub">Ayudantes que pones dentro de tus plataformas: tu sitio, tu tienda o tu intranet. Cada uno con su avatar, su saludo y los sitios donde funciona.</p>
        </div>
        <span className="dthead__count tabular-nums" aria-label={`${dots.length} de ${MAX_DOTS} Dots`}>
          {dots.length}/{MAX_DOTS}
        </span>
        <button className="cbtn cbtn--primary glass-pill" onClick={() => setEditing("new")} disabled={dots.length >= MAX_DOTS}>
          + Nuevo Dot
        </button>
      </header>
      <ul className="dtgrid">
        {dots.map((d) => (
          <li key={d.id} className="dtcard" data-off={!d.active || undefined}>
            <button type="button" onClick={() => setEditing(d.id)} aria-label={`Editar ${d.name}`} className="dtcard__main">
              <span className="dtcard__stage" style={{ ["--dot" as string]: d.color }}>
                <span className="dtcard__bubble" style={{ background: d.color }}>
                  <AvatarView avatar={avatars.find((a) => a.id === d.avatarId)} size={46} />
                </span>
              </span>
              <span className="dtcard__body">
                <span className="dtcard__name">{d.name}</span>
                <span className="dtcard__meta">{d.platform || "Sin plataforma"}</span>
                <span className="dtcard__chips">
                  <span>{d.origins.length} {d.origins.length === 1 ? "sitio" : "sitios"}</span>
                  {d.voice && <span>Voz</span>}
                  {d.emotions && <span>Emociones</span>}
                  {d.skillIds.length > 0 && <span>{d.skillIds.length} {d.skillIds.length === 1 ? "habilidad" : "habilidades"}</span>}
                </span>
              </span>
            </button>
            <div className="dtcard__foot">
              <span className="dtcard__state" data-on={d.active}>
                <i aria-hidden />
                {d.active ? "Activo" : "Pausado"}
              </span>
              <MiniSwitch checked={d.active} onChange={(v) => setDotActive(company.id, d.id, v)} label={`Activar ${d.name}`} />
            </div>
          </li>
        ))}
        {dots.length < MAX_DOTS && (
          <li>
            <button type="button" className="dtnew" onClick={() => setEditing("new")}>
              <span className="dtnew__plus" aria-hidden>+</span>
              <b>{dots.length === 0 ? "Crea tu primer Dot" : "Nuevo Dot"}</b>
              <small>{dots.length === 0 ? "Lo creas aquí y copias el código a tu sitio web." : "Otro ayudante para otra plataforma."}</small>
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

/** What this Dot may do: one row per company skill, with its description, a count and a search when there are many. */
function SkillPicker({ catalog, error, selected, onToggle }: { catalog: Skill[] | null; error: string; selected: string[]; onToggle: (id: string) => void }) {
  const [q, setQ] = useState("");
  const shown = (catalog ?? []).filter((sk) => sk.slug.includes(q.trim().toLowerCase()) || sk.description.toLowerCase().includes(q.trim().toLowerCase()));
  const on = (catalog ?? []).filter((sk) => sk.enabled && selected.includes(sk.id)).length;
  return (
    <section className="grid gap-2" aria-label="Habilidades del Dot">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-medium">Habilidades</h3>
        {catalog && !error && catalog.length > 0 && <span className="text-[12.5px] text-muted">{on} de {catalog.filter((x) => x.enabled).length} elegidas</span>}
      </div>
      <p className="text-[12.5px] text-muted">Qué puede hacer este Dot con los sistemas de la empresa. Las habilidades se crean en Integraciones → Skills.</p>
      {catalog === null && <p className="text-sm text-muted">Cargando habilidades…</p>}
      {catalog !== null && error && <p className="text-sm text-muted" role="alert">No pudimos cargar las habilidades. {error}</p>}
      {catalog !== null && !error && catalog.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted">Esta empresa aún no tiene habilidades. Cuando las crees, aparecerán aquí para elegirlas.</p>
      )}
      {catalog !== null && !error && catalog.length > 0 && (
        <>
          {catalog.length > 6 && (
            <input aria-label="Buscar habilidad" className="input !py-2" placeholder="Buscar habilidad…" value={q} onChange={(e) => setQ(e.target.value)} />
          )}
          <ul className="grid gap-2">
            {shown.map((sk) => {
              const checked = selected.includes(sk.id);
              return (
                <li key={sk.id}>
                  <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 ${checked ? "border-[var(--accent)]" : "border-line"} ${sk.enabled ? "" : "cursor-not-allowed opacity-60"}`}>
                    <input type="checkbox" className="mt-1" checked={checked} disabled={!sk.enabled} onChange={() => onToggle(sk.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[13.5px]">{sk.slug}</span>
                      <span className="block text-[12.5px] text-muted">{sk.description || "Sin descripción"}</span>
                      {!sk.enabled && <span className="mt-1 block text-[12px] text-muted">Apagada: enciéndela en Skills para usarla aquí.</span>}
                    </span>
                  </label>
                </li>
              );
            })}
            {shown.length === 0 && <li className="text-sm text-muted">Ninguna habilidad coincide con «{q}».</li>}
          </ul>
        </>
      )}
    </section>
  );
}

function Editor({ company, dot, onDone, canOpenAvatars }: { company: Scope; dot?: Dot; onDone: () => void; canOpenAvatars: boolean }) {
  const avatars = useAvatars(company.id);
  const [d, setD] = useState<DotDraft>(dot ? draftOf(dot) : EMPTY_DRAFT);
  const [origin, setOrigin] = useState("");
  const [site, setSite] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [tab, setTab] = useState<"basico" | "apariencia" | "conducta" | "instalar">("basico");
  const [catalog, setCatalog] = useState<Skill[] | null>(null);
  const [catalogErr, setCatalogErr] = useState("");
  useEffect(() => {
    let live = true;
    void listSkills().then((r) => {
      if (!live) return;
      setCatalog(r.ok ? r.data : []);
      setCatalogErr(r.ok ? "" : r.message);
    });
    return () => {
      live = false;
    };
  }, []);
  const set = <K extends keyof DotDraft>(k: K, v: DotDraft[K]) => (setD((x) => ({ ...x, [k]: v })), setError(""));
  const avatar = avatars.find((a) => a.id === d.avatarId);
  const originClean = origin.trim() ? (origin.trim().startsWith("*.") ? "*." + cleanOrigin(origin.trim().slice(2)) : cleanOrigin(origin)) : "";
  const originOk = originClean !== "" && originClean !== "*.";

  function addOrigin() {
    if (!originOk) return setError("Escribe un sitio válido, por ejemplo acme.co o *.acme.co.");
    if (d.origins.includes(originClean)) return setError("Ese sitio ya está en la lista.");
    if (d.origins.length >= MAX_ORIGINS) return setError(`Máximo ${MAX_ORIGINS} sitios por Dot.`);
    set("origins", [...d.origins, originClean]);
    setOrigin("");
  }

  const snippet = dot ? embedSnippet(dot, typeof window === "undefined" ? "" : window.location.origin) : "";
  const siteHost = cleanOrigin(site);

  const TABS = [
    ["basico", "Básico"],
    ["apariencia", "Apariencia"],
    ["conducta", "Comportamiento"],
    ...(dot ? ([["instalar", "Instalación"]] as const) : []),
  ] as const;

  return (
    <form
      className="dted"
      aria-label={dot ? `Editar ${dot.name}` : "Nuevo Dot"}
      onSubmit={(e) => {
        e.preventDefault();
        const skillIds = catalog ? usableSkillIds(d.skillIds, catalog) : d.skillIds;
        const r = dot ? updateDot(company.id, dot.id, { ...d, skillIds }) : createDot(company.id, { ...d, skillIds });
        if (!r.ok) return setError(r.message);
        onDone();
      }}
    >
      <header className="dted__head">
        <div className="dted__crumbs">
          <button type="button" className="dted__back" onClick={onDone}>
            ← Volver a Dots
          </button>
          <Crumbs items={[{ label: "Inicio", onClick: () => goToPanel({ s: "resumen" }) }, { label: "Dots", onClick: onDone }, { label: dot ? dot.name : "Nuevo Dot" }]} />
        </div>
        <h2 className="dted__title">{dot ? dot.name : "Nuevo Dot"}</h2>
        <div role="tablist" aria-label="Secciones del Dot" className="ktabs">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className="ktab" onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="dted__cols">
        <div className="dted__main">
          {tab === "basico" && (
            <div className="dtsec">
              <div className="dtgrid2">
                <Field label="Nombre">{({ id }) => <input id={id} className="input !py-2.5" maxLength={40} value={d.name} onChange={(e) => set("name", e.target.value)} />}</Field>
                <Field label="Plataforma" hint="Dónde vive, en tus palabras: Tienda online, Intranet…">
                  {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2.5" maxLength={60} value={d.platform} onChange={(e) => set("platform", e.target.value)} />}
                </Field>
              </div>
              <Field label="Saludo" hint="Lo primero que ve el visitante al abrir el chat.">
                {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2.5" maxLength={200} value={d.greeting} onChange={(e) => set("greeting", e.target.value)} />}
              </Field>
              <Field label="Instrucciones" hint="Qué debe y qué no debe hacer en esta plataforma.">
                {({ id, describedBy }) => <textarea id={id} aria-describedby={describedBy} className="input min-h-28 !py-2.5" maxLength={1000} value={d.instructions} onChange={(e) => set("instructions", e.target.value)} />}
              </Field>
              <div>
                <p className="mb-1 text-sm font-medium">Sitios permitidos</p>
                <p className="mb-2 text-[13px] text-muted">Solo funciona en estos sitios. Con *.acme.co también sirve en sus subdominios.</p>
                <div className="flex flex-wrap gap-2">
                  <input aria-label="Añadir un sitio" className="input !h-10 !w-auto min-w-[200px] flex-1 !py-2" value={origin} onChange={(e) => (setOrigin(e.target.value), setError(""))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addOrigin())} placeholder="acme.co" autoCapitalize="none" spellCheck={false} />
                  <button type="button" className="cbtn !h-10 !px-4 !text-sm" onClick={addOrigin}>
                    Añadir
                  </button>
                </div>
                {d.origins.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {d.origins.map((o) => (
                      <li key={o} className="flex items-center gap-1 rounded-full border border-line px-3 py-1 text-sm">
                        {o}
                        <button type="button" className="px-1 text-muted hover:text-[var(--fg)]" aria-label={`Quitar ${o}`} onClick={() => set("origins", d.origins.filter((x) => x !== o))}>
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {tab === "apariencia" && (
            <div className="dtsec">
              <div>
                <p className="mb-1.5 text-sm font-medium">Avatar</p>
                {avatars.length === 0 ? (
                  <p className="text-sm text-muted">
                    Aún no tienes avatares, así que usará el personaje de Maker.{" "}
                    {canOpenAvatars && (
                      <button type="button" className="underline" onClick={() => goToPanel({ s: "avatares" })}>
                        Crear un avatar
                      </button>
                    )}
                  </p>
                ) : (
                  <div role="radiogroup" aria-label="Avatar" className="flex flex-wrap gap-2">
                    {[{ id: "", name: "Maker" }, ...avatars].map((a) => (
                      <button key={a.id} type="button" role="radio" aria-checked={d.avatarId === a.id} onClick={() => set("avatarId", a.id)} className="flex w-[92px] flex-col items-center gap-1 rounded-2xl border border-line px-2 py-2.5 text-xs transition hover:bg-[var(--glass-strong)] aria-checked:border-[var(--accent)] aria-checked:shadow-[0_0_0_1px_var(--accent)]">
                        <AvatarView avatar={avatars.find((x) => x.id === a.id)} size={48} />
                        <span className="w-full truncate">{a.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
                <div>
                  <p className="mb-1.5 text-sm font-medium">Color</p>
                  <div role="radiogroup" aria-label="Color" className="flex gap-2">
                    {DOT_COLORS.map((c) => (
                      <button key={c} type="button" role="radio" aria-checked={d.color === c} aria-label={c} onClick={() => set("color", c)} className="size-8 rounded-full border border-black/10 aria-checked:ring-2 aria-checked:ring-[var(--accent)] aria-checked:ring-offset-2 aria-checked:ring-offset-[var(--bg)]" style={{ background: c }} />
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-sm font-medium">Esquina</p>
                  <div role="radiogroup" aria-label="Esquina" className="flex gap-2">
                    {(["derecha", "izquierda"] as DotPosition[]).map((p) => (
                      <button key={p} type="button" role="radio" aria-checked={d.position === p} onClick={() => set("position", p)} className="rounded-full border border-line px-3.5 py-1.5 text-sm capitalize aria-checked:border-[var(--accent)] aria-checked:font-medium">
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <Switch checked={d.startOpen} onChange={(v) => set("startOpen", v)} label="Empezar abierto" hint="Apagado: el visitante ve una burbuja y la abre con un clic. Encendido: el chat aparece desde que carga la página." />
            </div>
          )}

          {tab === "conducta" && (
            <div className="dtsec">
              <div className="grid gap-2">
                <Switch checked={d.emotions} onChange={(v) => set("emotions", v)} label="Que el avatar cambie de cara" hint="El agente avisa cómo se siente con una etiqueta entre corchetes, como [triste], y el avatar cambia a esa cara." />
                <Switch checked={d.voice} onChange={(v) => set("voice", v)} label="Que hable en voz alta" hint="Usa la voz de ElevenLabs. El avatar se mueve al ritmo del audio. Apagado, solo escribe." />
                {d.emotions && <TagHelp />}
              </div>
              <SkillPicker catalog={catalog} error={catalogErr} selected={d.skillIds} onToggle={(id) => set("skillIds", toggleSkill(d.skillIds, id))} />
            </div>
          )}

          {tab === "instalar" && dot && (
            <div className="dtsec">
              <div>
                <h3 className="text-[15px] font-semibold">Pega este código en tu sitio</h3>
                <p className="mt-1 text-sm text-muted">Antes de cerrar la etiqueta body. El widget aún no se publica: el servidor lo servirá cuando exista.</p>
                <pre className="mt-3 overflow-x-auto rounded-2xl border border-line p-3 text-[12.5px]">
                  <code>{snippet}</code>
                </pre>
                <button
                  type="button"
                  className="cbtn !h-9 !px-4 !text-sm mt-2"
                  onClick={() => {
                    void navigator.clipboard?.writeText(snippet).then(() => setCopied(true));
                  }}
                >
                  {copied ? "Copiado" : "Copiar código"}
                </button>
              </div>
              <Field label="¿Funcionaría en este sitio?" hint="Prueba una dirección contra la lista de sitios permitidos.">
                {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2" value={site} onChange={(e) => setSite(e.target.value)} placeholder="tienda.acme.co" autoCapitalize="none" spellCheck={false} />}
              </Field>
              {site.trim() && (
                <p role="status" className="text-sm">
                  {!siteHost ? "Eso no parece una dirección." : originAllowed(dot.origins, siteHost) ? `Sí: ${siteHost} está permitido.` : `No: ${siteHost} no está en la lista, el Dot no cargaría ahí.`}
                </p>
              )}
            </div>
          )}
        </div>

        <aside className="dted__side">
          <Preview key={d.startOpen ? "open" : "closed"} d={d} avatar={avatar} name={d.name} />
        </aside>
      </div>

      <footer className="dted__foot">
        <p role={error ? "alert" : "status"} className="dted__msg" data-error={!!error || undefined}>
          {error || (dot ? "Los cambios se aplican al guardar." : "Se crea cuando le des a «Crear Dot».")}
        </p>
        {dot && (
          <DangerBtn className="!h-10 !px-4 !text-sm" onClick={() => setAsking(true)}>
            Borrar Dot
          </DangerBtn>
        )}
        <button type="submit" className="cbtn cbtn--primary glass-pill !h-10 !px-6">
          {dot ? "Guardar cambios" : "Crear Dot"}
        </button>
      </footer>
      {asking && dot && (
        <ConfirmDialog
          title={`¿Borrar el Dot «${dot.name}»?`}
          effects={["El chat deja de aparecer en los sitios donde pegaste su código: tus visitantes ya no lo verán.", "Se borran su saludo, sus instrucciones y sus habilidades asignadas."]}
          reversible="No se puede deshacer. Si solo quieres quitarlo un tiempo, pausalo desde la lista de Dots: conserva toda su configuración."
          confirmLabel="Borrar Dot"
          onCancel={() => setAsking(false)}
          onConfirm={() => (removeDot(company.id, dot.id), onDone())}
        />
      )}
    </form>
  );
}

/** The instruction the agent needs so it writes the tags; collapsed so it does not take room. */
function TagHelp() {
  const [copied, setCopied] = useState(false);
  return (
    <details className="rounded-2xl border border-line px-4 py-2.5 text-sm">
      <summary className="cursor-pointer select-none font-medium">¿Cómo avisa el agente su emoción?</summary>
      <p className="mt-2 text-[13px] text-muted">
        Al escribir o hablar, el agente pone una etiqueta antes de cada frase: <code>[feliz]</code>, <code>[sorprendido]</code>, <code>[pensativo]</code>, <code>[triste]</code>, <code>[molesto]</code> o <code>[neutral]</code>. El Dot la lee para cambiar la cara y la quita del texto: nadie la ve ni la oye. También entiende las etiquetas en inglés que suelen escribir los modelos de voz, como <code>[laughs]</code> o <code>[sad]</code>.
      </p>
      <p className="mt-2 text-[13px] text-muted">Con el Dot activo, el servidor agrega esta instrucción al agente solo. Aquí la tienes por si quieres probarla en otro lado:</p>
      <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-line p-2.5 text-[12.5px]">{EMOTION_INSTRUCTION}</pre>
      <button
        type="button"
        className="cbtn !h-8 !px-3.5 !text-[13px] mt-2"
        onClick={() => {
          void navigator.clipboard?.writeText(EMOTION_INSTRUCTION).then(() => setCopied(true));
        }}
      >
        {copied ? "Copiada" : "Copiar instrucción"}
      </button>
    </details>
  );
}

type Msg = { who: "bot" | "you"; text: string };

/**
 * The Dot as a visitor sees it, to try it out: write to it like a customer. It answers with emotion
 * tags (from the AI when the server has a key, a demo reply otherwise), the face follows the tags,
 * and with voice on it speaks. The avatar moves while it talks.
 */
function Preview({ d, avatar, name }: { d: DotDraft; avatar: ReturnType<typeof useAvatars>[number] | undefined; name: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [emo, setEmo] = useState<EmotionId>("neutral");
  const [speaking, setSpeaking] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [demo, setDemo] = useState(false);
  const [open, setOpen] = useState(d.startOpen);
  const [tagText, setTagText] = useState(SAMPLE_REPLY);
  const run = useRef<ReturnType<typeof playReply> | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => () => run.current?.cancel(), []);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [msgs, waiting]);

  const stop = () => run.current?.cancel();

  /** Adds a bot bubble and plays a reply into it: tags change the face, voice and motion included. */
  function say(raw: string) {
    stop();
    setMsgs((m) => [...m, { who: "bot", text: "" }]);
    const r = playReply(raw, d.voice, {
      onEmotion: (e) => d.emotions && setEmo(e),
      onText: (t) => setMsgs((m) => m.map((x, i) => (i === m.length - 1 && x.who === "bot" ? { ...x, text: t } : x))),
      onSpeaking: setSpeaking,
    });
    run.current = r;
    void r.promise.then(() => run.current === r && setEmo("neutral"));
  }

  async function send() {
    const text = input.trim();
    if (!text || waiting) return;
    stop();
    setInput("");
    const history = msgs.filter((m) => m.text).map((m) => ({ role: m.who === "you" ? "user" : "assistant", text: m.text }));
    setMsgs((m) => [...m, { who: "you", text }]);
    setWaiting(true);
    if (d.emotions) setEmo("pensativo"); // looks thoughtful while the answer comes
    let reply: string;
    try {
      const res = await fetch("/api/dots/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: d.name, platform: d.platform, instructions: d.instructions, emotions: d.emotions, message: text, history }) });
      const j = (await res.json().catch(() => null)) as { data?: { reply?: string } } | null;
      if (!res.ok || !j?.data?.reply) throw new Error("no reply");
      reply = j.data.reply;
      setDemo(false);
    } catch {
      reply = mockDotReply(text, d.emotions);
      setDemo(true);
    }
    setWaiting(false);
    say(reply);
  }

  const shown: Msg[] = [...(d.greeting ? [{ who: "bot" as const, text: d.greeting }] : []), ...msgs];
  const status = waiting ? "Escribiendo…" : speaking ? (d.voice ? "Hablando…" : "Respondiendo…") : "En línea";

  return (
    <section className="dtprev" aria-label="Preview">
      <h2 className="text-lg font-semibold">Preview</h2>
      <p className="mt-1 text-sm text-muted">Escríbele como si fueras un cliente. Verás su cara, su movimiento y, si activaste la voz, lo oirás.</p>
      {!open && (
        <div className="dtsite" aria-label="Así se ve en tu sitio">
          <span className="dtsite__bar" aria-hidden><i /><i /><i /></span>
          <span className="dtsite__lines" aria-hidden><i /><i /><i /></span>
          <button type="button" onClick={() => setOpen(true)} aria-label={`Abrir chat con ${name || "tu Dot"}`} className="dtsite__bubble" data-side={d.position} style={{ background: d.color }}>
            <AvatarView avatar={avatar} size={44} emotion={emo} live={false} />
          </button>
        </div>
      )}
      {open && <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-[var(--glass-solid)]">
        <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: d.color }}>
          <span className="grid size-14 flex-none place-items-center rounded-full bg-white/20">
            <AvatarView avatar={avatar} size={48} emotion={emo} live speaking={speaking} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold">{name || "Tu Dot"}</p>
            <p className="text-[12.5px] opacity-90" role="status">
              {status}
              {d.emotions && emo !== "neutral" && <> · {EMOTIONS[emo].label.toLowerCase()}</>}
            </p>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Minimizar chat" className="grid size-8 flex-none place-items-center rounded-full bg-white/20 text-lg leading-none hover:bg-white/30">
            –
          </button>
          {(speaking || waiting) && (
            <button type="button" className="rounded-full bg-white/20 px-3 py-1 text-[12.5px] hover:bg-white/30" onClick={stop} aria-label="Detener">
              Detener
            </button>
          )}
        </div>
        <div ref={list} className="grid h-64 content-start gap-2 overflow-y-auto px-3 py-3" aria-live="polite">
          {shown.map((m, i) => (
            <p key={i} className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13.5px] ${m.who === "you" ? "justify-self-end text-white" : "justify-self-start bg-[var(--bg)] shadow-sm"}`} style={m.who === "you" ? { background: d.color } : undefined}>
              {m.text || "…"}
            </p>
          ))}
          {waiting && <p className="justify-self-start rounded-2xl bg-[var(--bg)] px-3 py-2 text-[13.5px] text-muted shadow-sm">…</p>}
        </div>
        <form
          className="flex items-center gap-2 border-t border-line px-3 py-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <input aria-label="Escribe un mensaje" className="input !h-10 flex-1 !py-2" value={input} maxLength={500} onChange={(e) => setInput(e.target.value)} placeholder="Escribe un mensaje…" autoComplete="off" />
          <button type="submit" className="cbtn cbtn--primary glass-pill !h-10 !px-4 !text-sm" disabled={!input.trim() || waiting}>
            Enviar
          </button>
        </form>
      </div>}
      <p className="mt-2 text-[12.5px] text-muted">
        {d.voice ? "Con voz" : "Sin voz"} · {d.emotions ? "cambia de cara" : "cara fija"}
        {demo && " · Respuesta de ejemplo: este servidor no tiene IA configurada, así que no es la del agente real."}
      </p>
      <details className="mt-3 rounded-2xl border border-line px-4 py-2.5 text-sm">
        <summary className="cursor-pointer select-none font-medium">Probar una respuesta con etiquetas</summary>
        <div className="mt-2">
          <Field label="Respuesta del agente" hint="Las etiquetas entre corchetes cambian la cara y no se ven ni se oyen.">
            {({ id, describedBy }) => <textarea id={id} aria-describedby={describedBy} className="input min-h-20 !py-2" maxLength={600} value={tagText} onChange={(e) => setTagText(e.target.value)} />}
          </Field>
          <button type="button" className="cbtn cbtn--primary glass-pill !h-9 !px-4 !text-sm mt-2" onClick={() => say(tagText)} disabled={!tagText.trim() || waiting}>
            Reproducir
          </button>
        </div>
      </details>
    </section>
  );
}
