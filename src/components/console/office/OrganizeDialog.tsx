"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { countSkillRules, skillsOfApp, useGraph } from "@/lib/appgraph";
import { listSkills, type Skill } from "@/lib/skills";
import { ENVS, ENV_GROUPS, MAX_AREAS, MAX_DESKS, MAX_FLOORS, ZONES, ZONE_IDS, areaInfo, envOf, planVacate, seatLabel, type Assistant, type OfficeConfig, type Env, type OpResult, type Vacate, type ZoneId } from "@/lib/assistants";
import { Modal } from "./Modal";
import { DangerBtn } from "../ui";

type Ops = {
  addFloor: () => number;
  renameFloor: (i: number, name: string) => void;
  setCommons: (zones: ZoneId[]) => void;
  setFloorEnv: (i: number, env: Env) => void;
  addArea: (floor: number, name: string, desks: number) => string | null;
  updateArea: (id: string, p: { name?: string; desks?: number }) => OpResult;
  removeArea: (id: string) => OpResult;
  removeFloor: (i: number) => OpResult;
};

/** A name you type; it is saved when you leave the field, so the history gets one line, not one per letter. */
function NameField({ value, label, onCommit }: { value: string; label: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  return <input aria-label={label} className="input !h-9 !py-1.5 min-w-0 flex-1" maxLength={40} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => (v.trim() ? onCommit(v) : setV(value))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} autoComplete="off" />;
}

const round = "grid size-8 place-items-center rounded-full border border-line bg-[var(--glass-solid)] text-base transition hover:bg-[var(--glass-strong)] disabled:opacity-40";

/**
 * Floors, areas and desks. Nothing here deletes a person: whatever would leave someone without a desk
 * first shows who moves where and asks, and if there is no room it says so and does nothing.
 */
/** What this app's office can do: the skills the app uses and how many rules each has. Edited in Conexión. */
function AppSkills({ companyId, appId }: { companyId: string; appId: string }) {
  const graph = useGraph(companyId);
  const [all, setAll] = useState<Skill[] | null>(null);
  useEffect(() => {
    let live = true;
    void listSkills().then((r) => live && setAll(r.ok ? r.data : []));
    return () => {
      live = false;
    };
  }, []);
  const mine = all ? skillsOfApp(graph, appId, all).filter((s) => s.enabled) : [];
  return (
    <section className="rounded-2xl border p-4" style={{ borderColor: "var(--glass-border)" }} aria-label="Skills y reglas de esta app">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold">Skills y reglas de esta app</h3>
        <Link href="/empresa/keys" className="cbtn">
          Editar en Conexión
        </Link>
      </div>
      {all === null ? (
        <p className="mt-2 text-sm text-muted">Cargando…</p>
      ) : mine.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Esta app aún no usa skills. Conéctalas en Conexión.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5">
          {mine.map((s) => {
            const n = countSkillRules(graph[appId]?.skillRules?.[s.id]);
            return (
              <li key={s.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{s.slug}</span>
                <span className="shrink-0 text-muted">{n ? `${n} ${n === 1 ? "regla" : "reglas"}` : "sin reglas"}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function OrganizeDialog({ companyId, cfg, list, ops, onClose, only, byApp }: { companyId?: string; byApp?: boolean; cfg: OfficeConfig; list: Assistant[]; ops: Ops; onClose: () => void; /** Edit just this floor (floors that follow an app are not added or removed here) */ only?: number }) {
  const [ask, setAsk] = useState<Vacate | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [styling, setStyling] = useState<number | null>(null);
  const plan = ask ? planVacate(cfg, list, ask) : null;
  const who = (floor: number) => list.filter((a) => areaInfo(cfg, a.areaId)?.floor === floor).length;

  const done = (r: OpResult) => {
    setMsg(r.ok ? null : (r.reason ?? "No se pudo."));
    setAsk(null);
  };
  const resize = (areaId: string, desks: number) => {
    setMsg(null);
    const info = areaInfo(cfg, areaId);
    if (!info || desks < 1 || desks > MAX_DESKS) return;
    if (desks < info.area.desks && planVacate(cfg, list, { kind: "resize", areaId, desks }).there.length > 0) return setAsk({ kind: "resize", areaId, desks });
    done(ops.updateArea(areaId, { desks }));
  };
  const confirm = () => {
    if (!ask) return;
    if (ask.kind === "floor") done(ops.removeFloor(ask.index));
    else if (ask.kind === "area") done(ops.removeArea(ask.areaId));
    else done(ops.updateArea(ask.areaId, { desks: ask.desks }));
  };

  const askBox = plan && (
    <div role="alertdialog" aria-labelledby="org-ask" className="mt-3 rounded-2xl border border-line bg-[var(--glass-strong)] p-3.5 text-sm">
      <p id="org-ask" className="font-medium">
        {plan.fits ? `Esto deja sin puesto a ${plan.there.length === 1 ? plan.there[0].name : `${plan.there.length} asistentes`}. No se pierde nadie:` : `No hay puestos libres para ${plan.there.map((a) => a.name).join(", ")}.`}
      </p>
      {plan.fits ? (
        <ul className="mt-1.5 grid gap-0.5 text-muted">
          {plan.moves.map((m) => (
            <li key={m.id}>
              {m.name} pasa a {seatLabel(cfg, m.to)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-muted">Faltan {plan.there.length - plan.free} puestos. Agrega puestos en otra área o da de baja a quien ya no necesites, y vuelve a intentarlo.</p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" className="cbtn" onClick={() => setAsk(null)}>
          {plan.fits ? "Cancelar" : "Entendido"}
        </button>
        {plan.fits && (
          <button type="button" className="cbtn cbtn--primary glass-pill" onClick={confirm}>
            Mover y continuar
          </button>
        )}
      </div>
    </div>
  );

  return (
    <Modal title={only !== undefined ? `Editar ${cfg.floors[only]?.name ?? "oficina"}` : "Organizar la oficina"} subtitle={only !== undefined ? "Estilo y puestos de esta oficina, y las zonas comunes de todos. Todo cambio queda en el historial." : "Estilo y puestos de cada oficina, y las zonas comunes de todos. Todo cambio queda en el historial."} onClose={onClose} wide labelId="org-title">
      <div className="grid gap-4">
        {cfg.floors.map((f, fi) => only !== undefined && fi !== only ? null : (
          <section key={fi} className="grid gap-3 rounded-2xl border border-line bg-[var(--glass-solid)] p-3.5" aria-label={f.name}>
            <div className="flex flex-wrap items-center gap-2">
              {f.appId ? <b className="min-w-0 flex-1 truncate" title="El piso lleva el nombre de su app">{f.name}</b> : <NameField key={f.name} value={f.name} label={`Nombre del piso ${fi + 1}`} onCommit={(v) => ops.renameFloor(fi, v)} />}
              <span className="text-[13px] text-subtle">
                {who(fi)} {who(fi) === 1 ? "persona" : "personas"} · {f.areas.reduce((n, a) => n + a.desks, 0)} puestos
              </span>
              {!f.appId && <DangerBtn disabled={cfg.floors.length <= 1} onClick={() => (setMsg(null), who(fi) ? setAsk({ kind: "floor", index: fi }) : done(ops.removeFloor(fi)))} data-tip={cfg.floors.length <= 1 ? "La oficina necesita al menos un piso" : undefined} data-tip-pos="top">
                Quitar piso
              </DangerBtn>}
            </div>
            <ul className="grid gap-2">
              {f.areas.map((a) => {
                const n = list.filter((x) => x.areaId === a.id).length;
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-2">
                    <NameField key={a.name} value={a.name} label={`Nombre del área ${a.name}`} onCommit={(v) => done(ops.updateArea(a.id, { name: v }))} />
                    <div role="group" aria-label={`Puestos de ${a.name}`} className="flex items-center gap-1.5">
                      <button type="button" className={round} aria-label="Quitar un puesto" disabled={a.desks <= 1} onClick={() => resize(a.id, a.desks - 1)}>
                        −
                      </button>
                      <span className="min-w-[4.5rem] text-center text-sm tabular-nums" aria-live="polite">
                        {a.desks} {a.desks === 1 ? "puesto" : "puestos"}
                      </span>
                      <button type="button" className={round} aria-label="Agregar un puesto" disabled={a.desks >= MAX_DESKS} onClick={() => resize(a.id, a.desks + 1)}>
                        +
                      </button>
                    </div>
                    <span className="w-24 text-[13px] text-subtle">{n} {n === 1 ? "persona" : "personas"}</span>
                    <DangerBtn disabled={f.areas.length <= 1} onClick={() => (setMsg(null), n ? setAsk({ kind: "area", areaId: a.id }) : done(ops.removeArea(a.id)))} data-tip={f.areas.length <= 1 ? "Cada piso necesita al menos un área" : undefined} data-tip-pos="top">
                      Quitar
                    </DangerBtn>
                  </li>
                );
              })}
            </ul>
            <div>
              <button type="button" className="flex w-full items-center gap-3 rounded-xl border border-line bg-[var(--glass-solid)] px-3 py-2 text-left transition hover:bg-[var(--glass-strong)]" aria-expanded={styling === fi} onClick={() => setStyling(styling === fi ? null : fi)}>
                <i aria-hidden className="size-6 shrink-0 rounded-lg border border-black/10" style={{ background: ENVS[envOf(cfg, fi)].dot }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">Estilo: {ENVS[envOf(cfg, fi)].label}</span>
                  <span className="block truncate text-[13px] text-subtle">{ENVS[envOf(cfg, fi)].hint}</span>
                </span>
                <span className="text-sm text-muted">{styling === fi ? "Cerrar" : "Cambiar"}</span>
              </button>
              {styling === fi && (
                <div className="mt-2 grid gap-3 rounded-xl border border-line p-3">
                  {ENV_GROUPS.map((g) => (
                    <div key={g.label}>
                      <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-subtle">{g.label}</p>
                      <div role="group" aria-label={g.label} className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {g.ids.map((id) => (
                          <button key={id} type="button" aria-pressed={envOf(cfg, fi) === id} data-tip={ENVS[id].hint} data-tip-pos="top" onClick={() => ops.setFloorEnv(fi, id)} className="flex min-w-0 items-center gap-2 rounded-xl border border-line bg-[var(--glass-solid)] px-2.5 py-2 text-left text-sm transition hover:bg-[var(--glass-strong)] aria-pressed:border-[var(--accent)] aria-pressed:font-medium aria-pressed:shadow-[0_0_0_1px_var(--accent)]">
                            <i aria-hidden className="size-4 shrink-0 rounded-md border border-black/10" style={{ background: ENVS[id].dot }} />
                            <span className="min-w-0 truncate">{ENVS[id].label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <button type="button" className="cbtn" disabled={f.areas.length >= MAX_AREAS} onClick={() => (setMsg(null), ops.addArea(fi, "", 6))}>
                + Agregar área
              </button>
              {f.areas.length >= MAX_AREAS && <span className="ml-2 text-[13px] text-subtle">Hasta {MAX_AREAS} áreas por piso</span>}
            </div>
            {ask && ((ask.kind === "floor" && ask.index === fi) || (ask.kind !== "floor" && f.areas.some((a) => a.id === ask.areaId))) && askBox}
          </section>
        ))}
        <section className="grid gap-2.5 rounded-2xl border border-line bg-[var(--glass-solid)] p-3.5" aria-label="Zonas comunes de toda la empresa">
          <div>
            <h3 className="text-[15px] font-semibold">Zonas comunes</h3>
            <p className="text-[13px] text-subtle">Son de todos: lo que actives aquí aparece para todas las oficinas por igual.</p>
          </div>
          <div role="group" aria-label="Zonas comunes" className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-line px-3 py-1 text-sm opacity-70">Piscina y café</span>
            {ZONE_IDS.map((z) => {
              const on = cfg.commons.includes(z);
              return (
                <button key={z} type="button" aria-pressed={on} data-tip={ZONES[z].hint} data-tip-pos="top" onClick={() => ops.setCommons(on ? cfg.commons.filter((x) => x !== z) : [...cfg.commons, z])} className="rounded-full border border-line bg-[var(--glass-solid)] px-3 py-1 text-sm transition aria-pressed:border-[var(--accent)] aria-pressed:font-medium aria-pressed:shadow-[0_0_0_1px_var(--accent)]">
                  {on ? "✓ " : "+ "}
                  {ZONES[z].label}
                </button>
              );
            })}
          </div>
        </section>
        {companyId && only !== undefined && cfg.floors[only]?.appId && <AppSkills companyId={companyId} appId={cfg.floors[only].appId!} />}
        {msg && (
          <p role="alert" className="rounded-2xl border border-[var(--danger,#e5484d)] p-3 text-sm">
            {msg}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {only === undefined && !byApp && <button type="button" className="cbtn" disabled={cfg.floors.length >= MAX_FLOORS} onClick={() => (setMsg(null), ops.addFloor())}>
              + Agregar piso
            </button>}
            {only === undefined && !byApp && cfg.floors.length >= MAX_FLOORS && <span className="ml-2 text-[13px] text-subtle">Hasta {MAX_FLOORS} pisos</span>}
          </div>
          <button type="button" className="cbtn cbtn--primary glass-pill" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </Modal>
  );
}
