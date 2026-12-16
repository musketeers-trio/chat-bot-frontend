"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ENVS, ENV_GROUPS, MAX_FLOORS, ZONES, areaInfo, envOf, freeSeats, seatLabel, totalDesks, useOffice, type Env, type HireDraft } from "@/lib/assistants";
import { useMyLook, saveMyLook } from "@/lib/office-me";
import { answerNotice, raiseNotice, sampleNotice, useInbox } from "@/lib/office-inbox";
import { pendingByAssistant, setOrderStatus, useTrace } from "@/lib/office-trace";
import { useSettings } from "@/lib/settings";
import { appLogoId, useLogos } from "@/lib/company-logo";
import { playChime, setSoundOn, useSoundOn, warmOfficeVoices } from "@/lib/office-sound";
import { useTheme } from "../../ThemeToggle";
import { IconTrash } from "../../icons";
import { DangerBtn, Tabs } from "../ui";
import { useMinWidth } from "../useWide";
import { AssistantList } from "./AssistantList";
import { AssistantPanel } from "./AssistantPanel";
import { Avatar } from "./Avatar";
import { FloorNav } from "./FloorNav";
import { Hire } from "./Hire";
import { Dock, InboxPanel, NoticeDialog } from "./Inbox";
import { Modal } from "./Modal";
import { areaSpot, buildLayout, hireSpot, placements, zoneSpot, type View } from "./layout";
import { MyLook } from "./MyLook";
import { OrganizeDialog } from "./OrganizeDialog";
import type { SceneCmd } from "./OfficeScene";
import { TraceView } from "./TraceView";
import { canWebGL, useReducedMotion } from "./webgl";
import "./office.css";

// three.js stays out of the first load: it is only fetched when someone opens this section.
const AvatarFactory = dynamic(() => import("./AvatarFactory"), { ssr: false });
const BuildingScene = dynamic(() => import("./BuildingScene"), { ssr: false, loading: () => <div className="office__loading" role="status">Levantando el edificio…</div> });
const OfficeScene = dynamic(() => import("./OfficeScene"), { ssr: false, loading: () => <div className="office__loading" role="status">Preparando la oficina…</div> });

type Tab = "oficina" | "edificio" | "lista" | "historial";

export function Office({ companyId, companyName, actor, apps }: { companyId: string; companyName: string; actor: string; /** The company's apps: each one gets its own floor */ apps?: { id: string; name: string }[] }) {
  const { list, config, capacity, full, hire, update, moveTo, remove, order, setFloorEnv, syncApps, addFloor, renameFloor, setCommons, addArea, updateArea, removeArea, removeFloor } = useOffice(companyId, actor);
  const events = useTrace(companyId);
  const notices = useInbox(companyId);
  const pending = useMemo(() => pendingByAssistant(events), [events]);
  // Whoever has an open order is at work; everyone else has nothing to do and goes to the common areas by themselves.
  const busyIds = useMemo(() => new Set(list.filter((a) => a.active && pending.has(a.id)).map((a) => a.id)), [list, pending]);
  const open = useMemo(() => notices.filter((n) => n.status === "abierto" && list.some((a) => a.id === n.assistantId)), [notices, list]);
  // A new notice: a short chime (the hand goes up in the scene). The ones already there on load stay quiet.
  const heard = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(open.map((n) => n.id));
    const fresh = heard.current ? open.find((n) => !heard.current!.has(n.id)) : undefined;
    if (fresh) playChime(list.find((a) => a.id === fresh.assistantId));
    heard.current = ids;
  }, [open, list]);
  // An assistant that was working and now has nothing left to do says so, and goes to the common areas.
  const wasBusy = useRef<Set<string> | null>(null);
  useEffect(() => {
    const prev = wasBusy.current;
    wasBusy.current = new Set(busyIds);
    if (!prev) return;
    const done = list.find((a) => a.active && prev.has(a.id) && !busyIds.has(a.id));
    if (done) playChime(done, "done");
  }, [busyIds, list]);
  useEffect(() => {
    warmOfficeVoices(list);
  }, [list]);
  const waitingIds = useMemo(() => new Set(open.map((n) => n.assistantId)), [open]);
  const wide = useMinWidth(1280);
  const [settings] = useSettings();
  const dark = useTheme() === "dark";
  const reduced = useReducedMotion();
  const [gl] = useState(() => canWebGL());
  const [tab, setTab] = useState<Tab>(() => (gl && !window.matchMedia("(max-width: 767px)").matches ? "oficina" : "lista"));
  const [mode, setMode] = useState<View["mode"]>(apps && apps.length > 1 ? "all" : "solo");
  const [focus, setFocus] = useState(0);
  const [cmd, setCmd] = useState<SceneCmd>({ n: 0, kind: "fit" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [hiring, setHiring] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const [editingMe, setEditingMe] = useState(false);
  const myLook = useMyLook(companyId, settings.accent);
  const [inboxOpen, setInboxOpen] = useState(false);
  const soundOn = useSoundOn();
  const [styleOpen, setStyleOpen] = useState(true);
  const [leftTab, setLeftTab] = useState<"asistentes" | "avisos">("asistentes");
  const [noticeId, setNoticeId] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [filterId, setFilterId] = useState("");
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const floors = config.floors.length;
  const view: View = useMemo(() => ({ mode, focus: Math.min(focus, floors - 1) }), [mode, focus, floors]);
  const lay = useMemo(() => buildLayout(config, view), [config, view]);
  // Each floor has its own scenery; seen from outside (all floors) the office's own applies.
  const viewEnv: Env = mode === "solo" ? envOf(config, view.focus) : config.env;
  const appsKey = apps ? JSON.stringify(apps) : "";
  useEffect(() => {
    if (apps) syncApps(apps);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- appsKey stands for apps
  }, [appsKey, syncApps]);
  const places = useMemo(() => placements(list, config, lay), [list, config, lay]);
  const floorOf = useCallback((areaId: string) => areaInfo(config, areaId)?.floor ?? 0, [config]);
  const visible = list.filter((a) => lay.shown.includes(floorOf(a.areaId)));
  const counts = useMemo(() => config.floors.map((_, f) => list.filter((a) => floorOf(a.areaId) === f).length), [config, list, floorOf]);
  const waitingByFloor = useMemo(() => config.floors.map((_, f) => open.filter((n) => floorOf(list.find((a) => a.id === n.assistantId)?.areaId ?? "") === f).length), [config, open, list, floorOf]);

  // "+ Contratar" hangs over the desk the next hire gets, but only when that desk is in view.
  const free = useMemo(() => {
    const all = freeSeats(config, list);
    return (mode === "solo" ? all.find((s) => s.floor === lay.focus) : null) ?? all[0] ?? null;
  }, [config, list, mode, lay.focus]);
  const hireAt = free ? hireSpot(config, lay, free) : null;
  const anchors = useMemo(() => {
    const out: { id: string; pos: [number, number, number] }[] = [];
    if (hireAt) out.push({ id: "hire", pos: hireAt });
    for (const it of lay.plaza.items) out.push({ id: `zone:${it.id}`, pos: zoneSpot(it.id, lay) });
    for (const f of lay.shown) {
      if (mode === "solo") {
        if (lay.plans[f].areas.length > 1) for (const ap of lay.plans[f].areas) out.push({ id: `area:${ap.id}`, pos: areaSpot(f, ap, lay) });
      } else {
        const o = lay.origin(f);
        out.push({ id: `floor:${f}`, pos: [o.x, 0.2, o.z + lay.plans[f].d / 2 - 0.4] });
      }
    }
    return out;
  }, [hireAt, lay, mode]);

  const initial = (companyName.trim().charAt(0) || "•").toUpperCase();
  const selected = list.find((a) => a.id === selectedId) ?? null;
  const noticeOpen = open.find((n) => n.id === noticeId) ?? null;
  const tabNow: Tab = wide && gl && tab === "lista" ? "oficina" : tab;
  const showScene = gl && tabNow === "oficina";
  const [q, setQ] = useState("");
  const [bnight, setBnight] = useState(true);
  const logos = useLogos(config.floors.map((f) => (f.appId ? appLogoId(companyId, f.appId) : "")));
  const stateOf = (a: { id: string; active: boolean }) => (!a.active ? "en pausa" : busyIds.has(a.id) ? "trabajando" : "descansando");
  const send = (kind: SceneCmd["kind"], id?: string) => setCmd((c) => ({ n: c.n + 1, kind, id }));

  const select = (id: string | null) => {
    setSelectedId(id);
    const a = list.find((x) => x.id === id);
    if (a && mode === "solo") setFocus(floorOf(a.areaId));
  };

  /** Takes you (and the camera) to an assistant: its floor, then the walk. */
  const goTo = (id: string) => {
    const a = list.find((x) => x.id === id);
    if (!a) return;
    setTab("oficina");
    setMode("solo");
    setFocus(floorOf(a.areaId));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => send("walk", id), 450);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const pick = (id: string) => select(id);

  // Enter talks to whoever you are next to: first their notice, if they have one; if not, their card.
  const keysOn = showScene && !hiring && !organizing && !editingMe && !noticeId && !selected && !inboxOpen && gl;
  useEffect(() => {
    if (!keysOn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !near) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, button, a, [role='dialog'], [role='alertdialog'], [contenteditable='true']")) return;
      e.preventDefault();
      const n = open.find((x) => x.assistantId === near);
      if (n) setNoticeId(n.id);
      else select(near);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onHire = (d: HireDraft) => {
    const a = hire(d);
    setHiring(false);
    if (!a) return;
    setMode("solo");
    setFocus(floorOf(a.areaId));
    setSelectedId(a.id);
    setFreshId(a.id);
    setTimeout(() => setFreshId(null), 1500);
  };

  const simulate = (ids: string[]) => {
    ids.forEach((id, i) => {
      const a = list.find((x) => x.id === id);
      if (a) raiseNotice(companyId, a, sampleNotice(a, i + open.length));
    });
  };
  const simulateSome = () => {
    const ready = list.filter((a) => a.active && !waitingIds.has(a.id));
    simulate(ready.slice(0, Math.min(3, Math.max(1, Math.ceil(ready.length / 3)))).map((a) => a.id));
  };
  const answer = (text: string) => {
    if (noticeOpen) answerNotice(companyId, noticeOpen.id, text, actor);
    setNoticeId(null);
  };

  const tool = "grid size-9 place-items-center rounded-full border border-line bg-[var(--glass-solid)] text-base transition hover:bg-[var(--glass-strong)]";
  const nearA = near ? list.find((a) => a.id === near) : null;
  const nearHas = near ? waitingIds.has(near) : false;
  

  const sceneEl = showScene ? (
              <div className="office glass" data-env={viewEnv} onPointerDown={(e) => (e.target as HTMLElement).tagName === "CANVAS" && (document.activeElement as HTMLElement | null)?.blur?.()} role="group" aria-label="Tu oficina en 3D. Para usarla con teclado, cambia a la vista Lista.">
                {(mode === "all" || viewEnv === "oficina") && <div className={`osky ${dark ? "osky--night" : ""}`} aria-hidden />}
                <OfficeScene logos={logos} list={list} busyIds={busyIds} waitingIds={waitingIds} layout={lay} env={viewEnv} cfg={config} places={places} selectedId={selectedId} freshId={freshId} onSelect={select} layer={layer} anchors={anchors} cmd={cmd} keysOn={keysOn} onNear={setNear} me={myLook} initial={initial} accent={settings.accent} dark={dark} reduced={reduced} />
                <div className="office__labels" ref={setLayer}>
                  {visible.map((a) => (
                    <span key={a.id} data-anchor={a.id} className="otag olabel" data-on={a.active} data-sel={a.id === selectedId} aria-hidden>
                      <i />
                      {a.name}
                    </span>
                  ))}
                  {visible
                    .filter((a) => waitingIds.has(a.id))
                    .map((a) => {
                      const n = open.find((x) => x.assistantId === a.id);
                      return mode === "solo" && n ? (
                        <button key={`w${a.id}`} type="button" data-anchor={`${a.id}:alert`} className="obubble olabel" aria-label={`${a.name} te escribe: ${n.text}`} onClick={() => setNoticeId(n.id)}>
                          <span className="obubble__who">{a.name}{open.filter((x) => x.assistantId === a.id).length > 1 ? ` · ${open.filter((x) => x.assistantId === a.id).length}` : ""}</span>
                          <span className="obubble__txt">{n.text}</span>
                          <span className="obubble__cta">Responder →</span>
                        </button>
                      ) : (
                        <button key={`w${a.id}`} type="button" data-anchor={`${a.id}:alert`} className="oalert olabel" aria-label={`${a.name} tiene algo que decirte`} onClick={() => setNoticeId(n?.id ?? null)}>
                          !
                        </button>
                      );
                    })}
                  <span data-anchor="me" className="ome olabel" aria-hidden>
                    Tú
                  </span>
                  {lay.plaza.items.map((it) => (
                    <span key={`z${it.id}`} data-anchor={`zone:${it.id}`} className="olabel ozone" aria-hidden>
                      {it.id === "cafe" || it.id === "agua" ? ENVS[viewEnv][it.id] : ZONES[it.id].label}
                    </span>
                  ))}
                  {mode === "solo" && lay.shown.flatMap((f) => [
                    ...(lay.plans[f].areas.length > 1 ? lay.plans[f].areas.map((ap) => (
                      <span key={ap.id} data-anchor={`area:${ap.id}`} className="olabel oarea" aria-hidden>
                        {config.floors[f].areas.find((x) => x.id === ap.id)?.name}
                      </span>
                    )) : []),
                  ])}
                  {mode === "all" && lay.shown.map((f) => (
                    <button type="button" key={`f${f}`} data-anchor={`floor:${f}`} className="olabel oarea ofloorbtn" onClick={() => (setMode("solo"), setFocus(f))} aria-label={`Entrar a la oficina ${config.floors[f].name}`}>
                      {logos[f] && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logos[f]} alt="" width={16} height={16} style={{ objectFit: "contain", marginRight: 6, verticalAlign: "-3px", display: "inline-block" }} />
                      )}
                      {config.floors[f].name} →
                    </button>
                  ))}
                  {hireAt && !full && list.length > 0 && (
                    <button type="button" data-anchor="hire" className="ohire olabel" onClick={() => setHiring(true)}>
                      + Contratar
                    </button>
                  )}
                </div>
                {mode === "solo" && tabNow === "oficina" && (
                  <div className="ostyle">
                    <button type="button" className="ostyle__tog" aria-expanded={styleOpen} aria-controls="ostyle-body" onClick={() => setStyleOpen((v) => !v)}>
                      <i aria-hidden style={{ background: ENVS[viewEnv].dot }} />
                      <span>Estilo · {ENVS[viewEnv].label}</span>
                      <b aria-hidden>{styleOpen ? "Ocultar" : "Cambiar"}</b>
                    </button>
                    {styleOpen && (
                      <div id="ostyle-body" className="ostyle__body">
                        {ENV_GROUPS.map((g) => (
                          <div key={g.label} role="group" aria-label={g.label}>
                            <p>{g.label}</p>
                            <div>
                              {g.ids.map((e) => (
                                <button key={e} type="button" aria-pressed={viewEnv === e} data-tip={ENVS[e].hint} data-tip-pos="left" onClick={() => setFloorEnv(view.focus, e)}>
                                  <i aria-hidden style={{ background: ENVS[e].dot }} />
                                  {ENVS[e].label}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <p className="ohint glass" aria-live="polite">
                  {nearA ? (
                    <>
                      <kbd>Enter</kbd> {nearHas ? `para ver qué quiere decirte ${nearA.name}` : `para abrir la ficha de ${nearA.name}`}
                    </>
                  ) : (
                    <>
                      <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> caminar · doble clic para ir · arrastra para girar 360° · Shift o clic derecho para mover · rueda o pellizco para acercar
                    </>
                  )}
                </p>
                {!wide && <Dock list={list} waitingIds={waitingIds} busyIds={busyIds} selectedId={selectedId} initial={initial} onPick={pick} />}
                {list.length === 0 && (
                  <div className="office__empty glass rise">
                    <p className="text-[17px] font-semibold tracking-tight">Tu oficina está vacía</p>
                    <p className="mt-1 text-sm text-muted">Contrata a tu primer asistente: dices qué hará y se sienta en su puesto.</p>
                    <button type="button" className="cbtn cbtn--primary glass-pill mt-4" onClick={() => setHiring(true)}>
                      Contratar a mi primer asistente
                    </button>
                  </div>
                )}
              </div>
  ) : null;


  const matches = (a: { name: string; role?: string }) => !q.trim() || `${a.name} ${a.role ?? ""}`.toLowerCase().includes(q.trim().toLowerCase());
  const rows = list.filter(matches);
  const pickRow = (id: string) => {
    select(id);
    if (tabNow === "oficina") goTo(id);
  };
  const sub = (a: (typeof list)[number]) => [a.role, seatLabel(config, a)].filter(Boolean).join(" · ");

  const selEl = (
      selected && !inboxOpen && (
        <Modal side title={selected.name} subtitle={[selected.role, seatLabel(config, selected)].filter(Boolean).join(" · ")} icon={<Avatar look={selected.look} initial={initial} size={56} label={selected.name} />} onClose={() => setSelectedId(null)} labelId="card-title" action={<button type="button" className="tool tool--danger" aria-label={`Quitar a ${selected.name}`} data-tip={`Quitar a ${selected.name}|Libera su puesto y borra su configuración`} data-tip-pos="bottom" onClick={() => setRemoving(selected.id)}><IconTrash size={18} /></button>}>
          <AssistantPanel
            key={selected.id}
            a={selected}
            cfg={config}
            list={list}
            notice={open.find((n) => n.assistantId === selected.id) ?? null}
            onOpenNotice={() => setNoticeId(open.find((n) => n.assistantId === selected.id)?.id ?? null)}
            onSimulate={() => simulate([selected.id])}
            onMove={(s) => moveTo(selected.id, s)}
            onFind={() => (setSelectedId(null), goTo(selected.id))}
            env={viewEnv}
            initial={initial}
            events={events}
            pending={pending.get(selected.id) ?? 0}
            onCloseOrder={(id) => setOrderStatus(companyId, id, "hecha", actor)}
            onChange={(p) => update(selected.id, p)}
            onOrder={(t) => order(selected.id, t)}
            onRemove={() => setRemoving(selected.id)}
            onHistory={() => (setFilterId(selected.id), setSelectedId(null), setTab("historial"))}
          />
        </Modal>
      )
  );

  const toRemove = removing ? list.find((x) => x.id === removing) : null;
  const removeEl = toRemove ? (
    <Modal title={`¿Quitar a ${toRemove.name}?`} subtitle="Esta acción no se puede deshacer" icon={<Avatar look={toRemove.look} initial={initial} size={56} label={toRemove.name} />} onClose={() => setRemoving(null)} labelId="remove-title">
      <p className="text-sm text-muted">Se borra su configuración y su historial de avisos, y su puesto queda libre para otro asistente.</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="cbtn" autoFocus onClick={() => setRemoving(null)}>
          Cancelar
        </button>
        <DangerBtn onClick={() => (remove(toRemove.id), setRemoving(null), setSelectedId(null))}>Sí, quitar a {toRemove.name}</DangerBtn>
      </div>
    </Modal>
  ) : null;

  const wideEl = wide ? (
      <div className="owork">
        {gl && <AvatarFactory />}
        <aside className="olist" aria-label="Tus asistentes">
          <div className="olist__head">
            <div className="min-w-0">
              <h2>Asistentes</h2>
              <p aria-live="polite">
                {list.length} de {capacity} puestos
              </p>
            </div>
            <button type="button" className="cbtn cbtn--primary" disabled={full} onClick={() => setHiring(true)} data-tip={full ? "Todos los puestos están ocupados: agrega puestos en «Editar oficina»" : undefined} data-tip-pos="bottom" data-tip-align="end">
              + Contratar
            </button>
          </div>
          <div className="olist__tabs" role="tablist" aria-label="Asistentes o avisos">
            <button type="button" role="tab" aria-selected={leftTab === "asistentes"} onClick={() => setLeftTab("asistentes")}>
              Asistentes
            </button>
            <button type="button" role="tab" aria-selected={leftTab === "avisos"} onClick={() => setLeftTab("avisos")}>
              Te toca
              {open.length > 0 && <span className="olist__count">{open.length}</span>}
            </button>
          </div>
          {leftTab === "avisos" ? (
            <>
              <div className="olist__scroll">
                <InboxPanel notices={notices} list={list} cfg={config} onOpen={setNoticeId} onGo={(id) => (select(id), goTo(id))} />
              </div>
              <button type="button" className="cbtn" onClick={simulateSome} disabled={list.length === 0} data-tip="Simula que algunos asistentes quieren decirte algo. Los avisos reales llegan cuando el servidor esté conectado." data-tip-pos="top">
                Simular avisos
              </button>
            </>
          ) : (
            <>
          <label className="olist__search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="sr-only">Buscar asistente</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" />
          </label>
          {list.length === 0 ? (
            <p className="olist__empty">Aún no hay asistentes. Contrata el primero: dices qué hará y se sienta en su puesto.</p>
          ) : rows.length === 0 ? (
            <p className="olist__empty">Nadie coincide con «{q}».</p>
          ) : (
            <ul className="olist__rows">
              {rows.map((a) => (
                <li key={a.id}>
                  <button type="button" className="orow" aria-current={a.id === selectedId ? "true" : undefined} onClick={() => pickRow(a.id)}>
                    <Avatar look={a.look} initial={initial} size={36} />
                    <span className="orow__txt">
                      <b>{a.name}</b>
                      <small>{sub(a) || stateOf(a)}</small>
                    </span>
                    {waitingIds.has(a.id) ? (
                      <span className="orow__badge">Te toca</span>
                    ) : (
                      <i className="orow__dot" data-state={stateOf(a)} data-tip={stateOf(a)} data-tip-pos="left" aria-label={stateOf(a)} />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
            </>
          )}
        </aside>

        <section className="omain" aria-label="Tu oficina">
          <div className="otool">
            <Tabs<Tab> label="Cómo ver tu oficina" value={tabNow} onChange={setTab} tabs={[...(gl ? [{ id: "oficina" as const, label: "Oficinas" }, ...(apps ? [{ id: "edificio" as const, label: "Edificio" }] : [])] : [{ id: "lista" as const, label: "Lista" }]), { id: "historial", label: "Historial" }]} />
            <div className="otool__right">
              {tabNow !== "historial" && (
                <>
                  
                  <button type="button" className="cbtn" aria-pressed={soundOn} onClick={() => (setSoundOn(!soundOn), !soundOn && playChime())} data-tip={soundOn ? "Silenciar los avisos" : "Activar el sonido de los avisos"} data-tip-pos="bottom">
                    {soundOn ? "Sonido: sí" : "Sonido: no"}
                  </button>
                  <button type="button" className="cbtn" onClick={() => setOrganizing(true)} data-tip="Puestos, áreas y zonas de esta oficina" data-tip-pos="bottom" data-tip-align="end">
                    {apps ? "Editar oficina" : "Organizar"}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="omain__stage">
            {tabNow === "historial" ? (
              <div className="omain__scroll">
                <TraceView events={events} onClose={(id) => setOrderStatus(companyId, id, "hecha", actor)} assistants={list.map((a) => ({ id: a.id, name: a.name }))} filterId={filterId} onFilter={setFilterId} />
              </div>
            ) : gl && tabNow === "edificio" ? (
              <div className={`obuilding ${bnight ? "obuilding--night" : ""}`} role="group" aria-label="Tu edificio en 3D: un piso por app. Arrastra para girarlo y toca un piso para entrar.">
                <button type="button" className="obuilding__tog" aria-pressed={bnight} onClick={() => setBnight((v) => !v)}>{bnight ? "Noche" : "Día"}</button>
                <BuildingScene logos={logos} night={bnight} cfg={config} list={list} companyName={companyName} focus={view.focus} dark={dark} onPick={(f) => (setMode("solo"), setFocus(f), setTab("oficina"))} />
              </div>
            ) : showScene ? (
              <>
                {sceneEl}
                <div className="ofloat ofloat--tl">
                  {apps ? (
                    mode === "solo" && floors > 1 && (
                      <button type="button" className="cbtn glass-pill" onClick={() => setMode("all")}>
                        ← Toda la empresa
                      </button>
                    )
                  ) : (
                    <FloorNav cfg={config} counts={counts} waiting={waitingByFloor} view={view} onPick={(v) => (setMode(v.mode), setFocus(v.focus))} />
                  )}
                </div>
                <div className="ofloat ofloat--br glass" role="group" aria-label="Mover la cámara">
                  <button type="button" className="otbtn" onClick={() => send("out")} aria-label="Alejar" data-tip="Alejar" data-tip-pos="top">
                    −
                  </button>
                  <button type="button" className="otbtn" onClick={() => send("in")} aria-label="Acercar" data-tip="Acercar" data-tip-pos="top">
                    +
                  </button>
                  <button type="button" className="otbtn" onClick={() => send("turnL")} aria-label="Girar a la izquierda" data-tip="Girar a la izquierda" data-tip-pos="top">
                    ↺
                  </button>
                  <button type="button" className="otbtn" onClick={() => send("turnR")} aria-label="Girar a la derecha" data-tip="Girar a la derecha" data-tip-pos="top">
                    ↻
                  </button>
                  <span className="otsep" aria-hidden />
                  <button type="button" className="otbtn otbtn--txt" onClick={() => send("fit")} data-tip="Todo el piso en pantalla" data-tip-pos="top">
                    Vista completa
                  </button>
                  <button type="button" className="otbtn otbtn--txt" onClick={() => send("me")} data-tip="La cámara te sigue mientras caminas" data-tip-pos="top">
                    Seguirme
                  </button>
                  <button type="button" className="otbtn otbtn--txt" onClick={() => setEditingMe(true)} data-tip="Cambia cómo te ves tú en la oficina" data-tip-pos="top" data-tip-align="end">
                    Mi personaje
                  </button>
                </div>
              </>
            ) : list.length === 0 ? (
              <div className="omain__scroll">
                <section className="glass panel text-center" aria-label="Oficina vacía">
                  <p className="text-[17px] font-semibold tracking-tight">Tu oficina está vacía</p>
                  <p className="mx-auto mt-1 max-w-md text-sm text-muted">Contrata a tu primer asistente: dices qué hará y se sienta en su puesto.</p>
                  {!gl && <p className="mt-4 text-[13px] text-subtle">Este navegador no puede dibujar la oficina en 3D. Verás a tus asistentes en lista.</p>}
                </section>
              </div>
            ) : (
              <div className="omain__scroll">
                <AssistantList list={list} cfg={config} waitingIds={waitingIds} selectedId={selectedId} onSelect={select} initial={initial} />
              </div>
            )}
          </div>
        </section>


        {selEl}
        {removeEl}
      {hiring && <Hire list={list} cfg={config} preferred={free} initial={initial} onCancel={() => setHiring(false)} onHire={onHire} />}
        {editingMe && <MyLook look={myLook} initial={initial} onSave={(l) => (saveMyLook(companyId, l), setEditingMe(false))} onClose={() => setEditingMe(false)} />}
        {organizing && <OrganizeDialog companyId={companyId} byApp={!!apps} only={apps && mode === "solo" ? view.focus : undefined} cfg={config} list={list} ops={{ addFloor, renameFloor, setCommons, setFloorEnv, addArea, updateArea, removeArea, removeFloor }} onClose={() => setOrganizing(false)} />}
        {noticeOpen && <NoticeDialog notice={noticeOpen} a={list.find((a) => a.id === noticeOpen.assistantId)} initial={initial} onAnswer={answer} onClose={() => setNoticeId(null)} onGo={() => (setNoticeId(null), select(noticeOpen.assistantId), goTo(noticeOpen.assistantId))} />}
      </div>
  ) : null;

  if (wide) return wideEl;

  return (
    <div className="grid gap-4 wspage">
      {gl && <AvatarFactory />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs<Tab>
            label="Cómo ver tu oficina"
            value={tab}
            onChange={setTab}
            tabs={[
              ...(gl ? [{ id: "oficina" as const, label: "Oficinas" }, ...(apps ? [{ id: "edificio" as const, label: "Edificio" }] : [])] : []),
              { id: "lista", label: "Lista", badge: list.length || undefined },
              { id: "historial", label: "Historial" },
            ]}
          />
          <p className="text-sm text-muted" aria-live="polite">
            {list.length} de {capacity} puestos ocupados
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="cbtn" onClick={() => setInboxOpen((o) => !o)} aria-pressed={inboxOpen}>
            Te toca{open.length > 0 && <b className="ml-1.5 rounded-full bg-[#ef4444] px-1.5 text-[12px] text-white">{open.length}</b>}
          </button>
          <button type="button" className="cbtn cbtn--primary glass-pill" disabled={full} onClick={() => setHiring(true)} data-tip={full ? "Todos los puestos están ocupados: agrega puestos en «Editar oficina»" : undefined} data-tip-pos="bottom" data-tip-align="end">
            Contratar
          </button>
        </div>
      </div>

      {tab !== "historial" && (
        <div className="grid gap-2.5" role="group" aria-label="Cómo es tu oficina">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex flex-wrap items-center gap-2">
              
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="cbtn" onClick={() => setOrganizing(true)}>
                {apps ? "Editar oficina" : "Organizar pisos y áreas"}
              </button>
              <span className="text-[13px] text-subtle">
                {floors} {floors === 1 ? "piso" : "pisos"} · {totalDesks(config)} puestos
                {floors >= MAX_FLOORS ? " (máximo)" : ""}
              </span>
            </div>
          </div>

          {showScene && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {apps ? (
                mode === "solo" && floors > 1 && (
                  <button type="button" className="cbtn" onClick={() => setMode("all")}>
                    ← Toda la empresa
                  </button>
                )
              ) : (
                <FloorNav cfg={config} counts={counts} waiting={waitingByFloor} view={view} onPick={(v) => (setMode(v.mode), setFocus(v.focus))} />
              )}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Mover la cámara">
                <button type="button" className={tool} onClick={() => send("out")} aria-label="Alejar" data-tip="Alejar" data-tip-pos="bottom">
                  −
                </button>
                <button type="button" className={tool} onClick={() => send("in")} aria-label="Acercar" data-tip="Acercar" data-tip-pos="bottom">
                  +
                </button>
                <button type="button" className={tool} onClick={() => send("turnL")} aria-label="Girar a la izquierda" data-tip="Girar a la izquierda" data-tip-pos="bottom">
                  ↺
                </button>
                <button type="button" className={tool} onClick={() => send("turnR")} aria-label="Girar a la derecha" data-tip="Girar a la derecha" data-tip-pos="bottom">
                  ↻
                </button>
                <button type="button" className="cbtn" onClick={() => send("fit")} data-tip="Todo el piso en pantalla" data-tip-pos="bottom">
                  Vista completa
                </button>
                <button type="button" className="cbtn" onClick={() => send("me")} data-tip="La cámara te sigue mientras caminas" data-tip-pos="bottom">
                  Seguirme
                </button>
                <button type="button" className="cbtn" onClick={() => setEditingMe(true)} data-tip="Cambia cómo te ves tú en la oficina" data-tip-pos="bottom">
                  Mi personaje
                </button>
              </div>
              <button type="button" className="cbtn" onClick={simulateSome} disabled={list.length === 0} data-tip="Simula que algunos asistentes quieren decirte algo. Los avisos reales llegan cuando el servidor lo permita." data-tip-pos="bottom">
                Simular avisos
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "historial" ? (
        <TraceView events={events} onClose={(id) => setOrderStatus(companyId, id, "hecha", actor)} assistants={list.map((a) => ({ id: a.id, name: a.name }))} filterId={filterId} onFilter={setFilterId} />
      ) : (
        <div className="grid gap-4">
          <div className="min-w-0">
            {gl && tabNow === "edificio" ? (
              <div className={`obuilding ${bnight ? "obuilding--night" : ""}`} role="group" aria-label="Tu edificio en 3D: un piso por app. Arrastra para girarlo y toca un piso para entrar.">
                <button type="button" className="obuilding__tog" aria-pressed={bnight} onClick={() => setBnight((v) => !v)}>{bnight ? "Noche" : "Día"}</button>
                <BuildingScene logos={logos} night={bnight} cfg={config} list={list} companyName={companyName} focus={view.focus} dark={dark} onPick={(f) => (setMode("solo"), setFocus(f), setTab("oficina"))} />
              </div>
            ) : showScene ? (
              sceneEl
            ) : list.length === 0 ? (
              <section className="glass panel text-center" aria-label="Oficina vacía">
                <p className="text-[17px] font-semibold tracking-tight">Tu oficina está vacía</p>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted">Contrata a tu primer asistente: dices qué hará y se sienta en su puesto.</p>
                <button type="button" className="cbtn cbtn--primary glass-pill mt-4" onClick={() => setHiring(true)}>
                  Contratar a mi primer asistente
                </button>
                {!gl && <p className="mt-4 text-[13px] text-subtle">Este navegador no puede dibujar la oficina en 3D. Verás a tus asistentes en lista.</p>}
              </section>
            ) : (
              <AssistantList list={list} cfg={config} waitingIds={waitingIds} selectedId={selectedId} onSelect={select} initial={initial} />
            )}
          </div>

        </div>
      )}

      {inboxOpen && (
        <Modal title="Te toca" subtitle={open.length === 0 ? "Nadie espera nada de ti." : `${open.length} ${open.length === 1 ? "aviso" : "avisos"} de tus asistentes`} onClose={() => setInboxOpen(false)} labelId="inbox-title">
          <InboxPanel notices={notices} list={list} cfg={config} onOpen={setNoticeId} onGo={(id) => (setInboxOpen(false), select(id), goTo(id))} />
        </Modal>
      )}
      {selEl}
      {removeEl}
      {hiring && <Hire list={list} cfg={config} preferred={free} initial={initial} onCancel={() => setHiring(false)} onHire={onHire} />}
      {editingMe && <MyLook look={myLook} initial={initial} onSave={(l) => (saveMyLook(companyId, l), setEditingMe(false))} onClose={() => setEditingMe(false)} />}
      {organizing && <OrganizeDialog companyId={companyId} byApp={!!apps} only={apps && mode === "solo" ? view.focus : undefined} cfg={config} list={list} ops={{ addFloor, renameFloor, setCommons, setFloorEnv, addArea, updateArea, removeArea, removeFloor }} onClose={() => setOrganizing(false)} />}
      {noticeOpen && <NoticeDialog notice={noticeOpen} a={list.find((a) => a.id === noticeOpen.assistantId)} initial={initial} onAnswer={answer} onClose={() => setNoticeId(null)} onGo={() => (setNoticeId(null), select(noticeOpen.assistantId), goTo(noticeOpen.assistantId))} />}
    </div>
  );
}
