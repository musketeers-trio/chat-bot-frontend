"use client";

import { useState } from "react";
import { CHANNELS, restLabel, seatLabel, type Assistant, type Channel, type Env, type Look, type OfficeConfig, type Rest, type Seat } from "@/lib/assistants";
import type { Notice } from "@/lib/office-inbox";
import type { TraceEvent } from "@/lib/office-trace";
import { TONES, type Tone } from "@/lib/settings";
import { VoicePicker } from "../../studio/Studio";
import { DangerBtn, Field, Switch } from "../ui";
import { Avatar } from "./Avatar";
import { DeskPicker } from "./DeskPicker";
import { Chips, LookEditor } from "./LookEditor";
import { TraceRow } from "./TraceView";

type Patch = Partial<Omit<Assistant, "id" | "areaId" | "slot" | "createdAt">>;

const Block = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="grid gap-3 border-t border-line pt-5 first:border-0 first:pt-0" aria-label={title}>
    <h3 className="text-[15px] font-semibold">{title}</h3>
    {children}
  </section>
);

export function AssistantPanel({ a, cfg, list, notice, onOpenNotice, onSimulate, onMove, onFind, env, initial, events, pending, onCloseOrder, onChange, onOrder, onRemove, onHistory }: { a: Assistant; cfg: OfficeConfig; list: Assistant[]; notice: Notice | null; onOpenNotice: () => void; onSimulate: () => void; onMove: (s: Seat) => void; onFind: () => void; env: Env; initial: string; events: TraceEvent[]; pending: number; onCloseOrder: (id: string) => void; onChange: (p: Patch) => void; onOrder: (text: string) => void; onRemove: () => void; onHistory: () => void }) {
  const [name, setName] = useState(a.name);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [order, setOrder] = useState("");
  const [moving, setMoving] = useState(false);
  const [view, setView] = useState<"actividad" | "ajustes">("actividad");
  const [filter, setFilter] = useState<"todo" | "ordenes" | "cambios">("todo");
  const mine = events.filter((e) => e.assistantId === a.id);
  const shown = mine.filter((e) => (filter === "todo" ? true : filter === "ordenes" ? e.kind === "order" : e.kind !== "order"));
  const look = (p: Partial<Look>) => onChange({ look: { ...a.look, ...p } });

  const avisos = (
      <Block title={`Avisos de ${a.name}`}>
        {notice ? (
          <div className="grid gap-2 rounded-2xl border border-[#ef4444] bg-[color-mix(in_oklab,#ef4444_8%,transparent)] p-3">
            <p className="text-sm">{notice.text}</p>
            <button type="button" className="cbtn cbtn--primary glass-pill self-start" onClick={onOpenNotice}>
              Responder
            </button>
          </div>
        ) : (
          <p className="text-sm text-muted">No tiene nada que decirte ahora. Cuando necesite algo, aparece una marca roja sobre su cabeza y en «Te toca».</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="cbtn" onClick={onFind}>
            Ir hacia {a.name}
          </button>
          <button type="button" className="cbtn" onClick={onSimulate} data-tip="Los avisos son una simulación hasta que el servidor los envíe" data-tip-pos="top">
            Simular un aviso
          </button>
        </div>
      </Block>
  );

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5" aria-label={`Ficha de ${a.name}`}>
      <Switch
        checked={a.active}
        onChange={(v) => onChange({ active: v })}
        label={a.active ? "Trabajando" : "Descansando"}
        hint={a.active ? "Responde a tus clientes" : `No responde. Está en pausa y se fue a ${restLabel(env, a.rest).toLowerCase()}`}
      />
      <div role="tablist" aria-label={`Secciones de ${a.name}`} className="flex gap-1 rounded-full border border-line bg-[var(--glass-solid)] p-1" onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") setView(view === "actividad" ? "ajustes" : "actividad"); }}>
        {([["actividad", pending > 0 ? `Actividad · ${pending}` : "Actividad"], ["ajustes", "Ajustes"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} tabIndex={view === id ? 0 : -1} onClick={() => setView(id)} className={`flex-1 rounded-full px-3 py-1.5 text-sm transition ${view === id ? "bg-[var(--accent)] font-medium text-[var(--accent-fg,#fff)]" : "text-muted hover:text-fg"}`}>
            {label}
          </button>
        ))}
      </div>
      {view === "actividad" ? (
        <>
      {notice && avisos}
      <Block title={`Historial de ${a.name}`}>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar el historial">
          {([["todo", "Todo"], ["ordenes", "Órdenes"], ["cambios", "Cambios"]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`rounded-full border px-3 py-1 text-[13px] transition ${filter === id ? "border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_10%,transparent)] font-medium text-fg" : "border-line text-muted hover:text-fg"}`}>
              {label}
              <span className="ml-1.5 tabular-nums text-subtle">{id === "todo" ? mine.length : id === "ordenes" ? mine.filter((e) => e.kind === "order").length : mine.filter((e) => e.kind !== "order").length}</span>
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-muted">
            {mine.length === 0 ? `Aún no hay movimientos. Cuando le pidas algo a ${a.name}, la tarea queda aquí.` : "No hay nada en este filtro."}
          </p>
        ) : (
          <ol className="grid gap-2" aria-label="Movimientos, del más reciente al más antiguo">
            {shown.slice(0, 60).map((e) => (
              <TraceRow key={e.id} e={e} showName={false} onClose={onCloseOrder} />
            ))}
          </ol>
        )}
        <button type="button" className="cbtn self-start" onClick={onHistory}>
          Ver el historial de toda la oficina
        </button>
      </Block>
      <Block title={`Pedirle algo a ${a.name}`}>
        <form
          className="grid gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!order.trim()) return;
            onOrder(order);
            setOrder("");
          }}
        >
          <Field label="¿Qué quieres que haga?" hint={`Por ejemplo: «Conéctate al sistema de pedidos y revisa los pendientes». Por ahora la orden queda registrada en el historial; cuando el servidor lo permita, ${a.name} la ejecuta.`}>
            {({ id, describedBy }) => <textarea id={id} aria-describedby={describedBy} className="input min-h-[64px] resize-y !py-2.5" maxLength={500} value={order} onChange={(e) => setOrder(e.target.value)} />}
          </Field>
          <button type="submit" className="cbtn cbtn--primary glass-pill self-start" disabled={!order.trim()}>
            Enviar orden a {a.name}
          </button>
        </form>
      </Block>

      {!notice && avisos}

        </>
      ) : (
        <>
      <Block title="Dónde se sienta">
        <p className="-mt-1 text-sm text-muted">{seatLabel(cfg, a)}. Si eliges un puesto ocupado, se intercambian.</p>
        {moving ? (
          <>
            <DeskPicker cfg={cfg} list={list} value={a} onPick={(s) => (onMove(s), setMoving(false))} swap meId={a.id} />
            <button type="button" className="cbtn self-start" onClick={() => setMoving(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <button type="button" className="cbtn self-start" onClick={() => setMoving(true)}>
            Cambiar de puesto
          </button>
        )}
      </Block>

      <Block title="Cuando no tiene nada que hacer">
        <p className="-mt-1 text-sm text-muted">{pending > 0 ? `Tiene ${pending === 1 ? "1 orden abierta" : `${pending} órdenes abiertas`}: se queda en su puesto hasta que las marques como hechas.` : "No tiene órdenes abiertas: sale solo a las zonas comunes y pasea entre ellas."} Este es el lugar que más le gusta.</p>
        <Chips<Rest> label="Lugar favorito" value={a.rest} onPick={(v) => onChange({ rest: v })} options={(["cafe", "agua", ...cfg.commons] as Rest[]).map((r) => ({ id: r, label: restLabel(env, r) }))} />
      </Block>

      <Block title="Qué hace">
        <Field label="Nombre">
          {({ id }) => (
            <input
              id={id}
              className="input !py-2.5"
              maxLength={40}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (e.target.value.trim()) onChange({ name: e.target.value.trim() });
              }}
              onBlur={() => !name.trim() && setName(a.name)}
              autoComplete="off"
            />
          )}
        </Field>
        <Field label="Puesto" hint="Por ejemplo: Ventas, Soporte, Agenda">
          {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2.5" maxLength={40} value={a.role} onChange={(e) => onChange({ role: e.target.value })} autoComplete="off" />}
        </Field>
        <Field label="Qué hace" hint="Una frase que lo explique">
          {({ id, describedBy }) => <textarea id={id} aria-describedby={describedBy} className="input min-h-[84px] resize-y !py-2.5" maxLength={280} value={a.task} onChange={(e) => onChange({ task: e.target.value })} />}
        </Field>
        <Field label="Instrucciones" hint="Opcional. Qué debe y qué no debe hacer.">
          {({ id, describedBy }) => <textarea id={id} aria-describedby={describedBy} className="input min-h-[96px] resize-y !py-2.5" maxLength={1000} value={a.instructions} onChange={(e) => onChange({ instructions: e.target.value })} />}
        </Field>
      </Block>

      <Block title="Dónde trabaja">
        <Chips<Channel>
          label="Canal"
          value={a.channel}
          onPick={(v) => onChange({ channel: v })}
          options={(Object.keys(CHANNELS) as Channel[]).map((c) => ({ id: c, label: CHANNELS[c].label, hint: CHANNELS[c].hint }))}
        />
      </Block>

      <Block title="Cómo habla">
        <Chips<Tone> label="Forma de hablar" value={a.tone} onPick={(v) => onChange({ tone: v })} options={(Object.keys(TONES) as Tone[]).map((t) => ({ id: t, label: TONES[t].label, hint: TONES[t].hint }))} />
        <Chips<string> label="Su voz en la oficina" value={a.voiceId.startsWith("gender:") ? a.voiceId : ""} onPick={(v) => onChange({ voiceId: v })} options={[{ id: "", label: "Automática" }, { id: "gender:f", label: "Mujer" }, { id: "gender:m", label: "Hombre" }]} />
        <div>
          <button type="button" className="cbtn" aria-expanded={voiceOpen} onClick={() => setVoiceOpen((o) => !o)}>
            {voiceOpen ? "Ocultar voces" : "Elegir su voz"}
          </button>
          {voiceOpen && (
            <div className="mt-3">
              <VoicePicker value={a.voiceId} onPick={(id) => onChange({ voiceId: id })} />
            </div>
          )}
        </div>
      </Block>

      <Block title="Cómo se ve">
        <div className="flex items-center gap-4 rounded-2xl border border-line bg-[var(--glass-solid)] p-3">
          <Avatar look={a.look} initial={initial} size={84} />
          <div className="min-w-0 text-sm text-muted">
            <p className="font-medium text-[var(--fg)]">{a.name}</p>
            <p>Cada cambio se ve de inmediato en la oficina.</p>
          </div>
        </div>
        <LookEditor look={a.look} onChange={look} />
      </Block>

      <Block title="Quitar de la oficina">
        {!confirm ? (
          <DangerBtn className="self-start" onClick={() => setConfirm(true)}>
            Quitar a {a.name}
          </DangerBtn>
        ) : (
          <div className="rounded-2xl border border-[var(--danger,#e5484d)] p-3.5" role="alert">
            <p className="text-sm">
              Se borra su configuración y su puesto queda libre. <b>No se puede deshacer.</b>
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" className="cbtn" onClick={() => setConfirm(false)}>
                Cancelar
              </button>
              <button type="button" className="cbtn !bg-[var(--danger,#e5484d)] !text-white" onClick={onRemove}>
                Sí, quitar a {a.name}
              </button>
            </div>
          </div>
        )}
      </Block>
        </>
      )}
    </div>
  );
}
