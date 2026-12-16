"use client";

import { useEffect, useMemo, useState } from "react";
import { NOTICE_KINDS, type Notice, type NoticeKind } from "@/lib/office-inbox";
import { areaInfo, type Assistant, type OfficeConfig } from "@/lib/assistants";
import { Field } from "../ui";
import { Avatar } from "./Avatar";
import { Modal } from "./Modal";

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "ahora" : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`;
};

/** What an assistant wants to tell you: pick one of its options or write your own answer. */
export function NoticeDialog({ notice, a, initial, onAnswer, onClose, onGo }: { notice: Notice; a: Assistant | undefined; initial: string; onAnswer: (answer: string) => void; onClose: () => void; onGo: () => void }) {
  const [text, setText] = useState("");
  return (
    <Modal title={`${notice.assistantName} quiere decirte algo`} subtitle={`${NOTICE_KINDS[notice.kind]} · ${ago(notice.at)}${notice.demo ? " · aviso de ejemplo" : ""}`} onClose={onClose} labelId="notice-title">
      <div className="grid gap-4">
        <div className="flex items-start gap-3">
          {a && <Avatar look={a.look} initial={initial} size={48} />}
          <p className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-line bg-[var(--glass-solid)] px-4 py-3 text-[15px]">{notice.text}</p>
        </div>
        {notice.options.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Respuestas rápidas">
            {notice.options.map((o) => (
              <button key={o} type="button" className="cbtn cbtn--primary glass-pill" onClick={() => onAnswer(o)}>
                {o}
              </button>
            ))}
          </div>
        )}
        <form
          className="grid gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) onAnswer(text);
          }}
        >
          <Field label={notice.options.length ? "O responde con tus palabras" : "Tu respuesta"}>
            {({ id }) => <textarea id={id} className="input min-h-[72px] resize-y !py-2.5" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />}
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button type="submit" className="cbtn cbtn--primary glass-pill" disabled={!text.trim()}>
                Enviar respuesta
              </button>
              {notice.kind === "aviso" && (
                <button type="button" className="cbtn" onClick={() => onAnswer("Visto")}>
                  Marcar como visto
                </button>
              )}
            </div>
            <button type="button" className="cbtn" onClick={onGo}>
              Ir hacia {notice.assistantName}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

/**
 * "Te toca": everything assistants are waiting for. With many assistants you filter by floor, area, who or what
 * kind of notice, and "Ir" takes you (and the camera) to them.
 */
export function InboxPanel({ notices, list, cfg, onOpen, onGo }: { notices: Notice[]; list: Assistant[]; cfg: OfficeConfig; onOpen: (id: string) => void; onGo: (assistantId: string) => void }) {
  const [floor, setFloor] = useState("");
  const [area, setArea] = useState("");
  const [kind, setKind] = useState<"" | NoticeKind>("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(list.map((a) => [a.id, a])), [list]);
  const open = notices.filter((n) => n.status === "abierto" && byId.has(n.assistantId));
  const areas = floor === "" ? cfg.floors.flatMap((f) => f.areas) : cfg.floors[Number(floor)]?.areas ?? [];
  const shown = open.filter((n) => {
    const info = areaInfo(cfg, byId.get(n.assistantId)?.areaId ?? "");
    if (floor !== "" && info?.floor !== Number(floor)) return false;
    if (area && info?.area.id !== area) return false;
    if (kind && n.kind !== kind) return false;
    const s = q.trim().toLowerCase();
    return !s || n.assistantName.toLowerCase().includes(s) || n.text.toLowerCase().includes(s);
  });
  const selFull = "input !h-9 w-full !py-1.5 !pr-8";
  const activeFilters = [q.trim(), floor, area, kind].filter(Boolean).length;

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted" aria-live="polite">
          {open.length === 0 ? "Nadie espera nada de ti." : `${shown.length} de ${open.length} ${open.length === 1 ? "aviso" : "avisos"}`}
        </p>
        {open.length > 1 && (
          <button type="button" className="cbtn !h-8 !px-3 text-[13px]" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)}>
            Filtrar{activeFilters ? ` · ${activeFilters}` : ""}
          </button>
        )}
      </div>
      {open.length > 1 && filtersOpen && (
        <div className="grid gap-2 rounded-2xl border border-line bg-[var(--glass-solid)] p-2.5" role="group" aria-label="Filtrar avisos">
          <input className="input !h-9 !py-1.5 w-full" type="search" placeholder="Buscar por nombre o texto" aria-label="Buscar por nombre o texto" value={q} onChange={(e) => setQ(e.target.value)} />
          {cfg.floors.length > 1 && (
            <select className={selFull} aria-label="Piso" value={floor} onChange={(e) => (setFloor(e.target.value), setArea(""))}>
              <option value="">Todos los pisos</option>
              {cfg.floors.map((f, i) => (
                <option key={i} value={i}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
          {areas.length > 1 && (
            <select className={selFull} aria-label="Área" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Todas las áreas</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          <select className={selFull} aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value as "" | NoticeKind)}>
            <option value="">Todos los tipos</option>
            {(Object.keys(NOTICE_KINDS) as NoticeKind[]).map((k) => (
              <option key={k} value={k}>
                {NOTICE_KINDS[k]}
              </option>
            ))}
          </select>
          {activeFilters > 0 && (
            <button type="button" className="cbtn !h-8 justify-self-start text-[13px]" onClick={() => (setQ(""), setFloor(""), setArea(""), setKind(""))}>
              Limpiar filtros
            </button>
          )}
        </div>
      )}
      <ul className="grid gap-2" aria-label="Avisos pendientes">
        {shown.map((n) => {
          const a = byId.get(n.assistantId) as Assistant;
          const info = areaInfo(cfg, a.areaId);
          return (
            <li key={n.id} className="grid gap-1.5 rounded-2xl border border-line bg-[var(--glass-solid)] p-3">
              <div className="flex items-center gap-2 text-[13px] text-subtle">
                <b className="text-[14px] font-semibold text-[var(--fg)]">{n.assistantName}</b>
                <span>
                  {info ? `${cfg.floors[info.floor].name} · ${info.area.name}` : ""}
                </span>
                <span className="ml-auto shrink-0 whitespace-nowrap">{ago(n.at)}</span>
              </div>
              <p className="text-[12px] font-semibold uppercase tracking-wide text-subtle">{NOTICE_KINDS[n.kind]}</p>
              <p className="text-sm">{n.text}</p>
              <div className="flex gap-2">
                <button type="button" className="cbtn cbtn--primary glass-pill" onClick={() => onOpen(n.id)}>
                  Responder
                </button>
                <button type="button" className="cbtn" onClick={() => onGo(n.assistantId)}>
                  Ir
                </button>
              </div>
            </li>
          );
        })}
        {open.length > 0 && shown.length === 0 && <li className="text-sm text-muted">Ningún aviso coincide con el filtro.</li>}
      </ul>
    </div>
  );
}

/** Everyone, always at hand: a face for each assistant with its state, and a red number when it has something to say. */
export function Dock({ list, waitingIds, busyIds, selectedId, initial, onPick }: { list: Assistant[]; waitingIds: Set<string>; busyIds: Set<string>; selectedId: string | null; initial: string; onPick: (id: string) => void }) {
  if (list.length === 0) return null;
  const sorted = [...list].sort((x, y) => Number(waitingIds.has(y.id)) - Number(waitingIds.has(x.id)));
  return (
    <ul className="odock glass" aria-label="Tus asistentes">
      {sorted.map((a) => {
        const w = waitingIds.has(a.id);
        const state = !a.active ? "en pausa" : busyIds.has(a.id) ? "trabaja" : "libre";
        return (
          <li key={a.id}>
            <button type="button" onClick={() => onPick(a.id)} aria-current={a.id === selectedId ? "true" : undefined} aria-label={`${a.name}, ${state}${w ? ", tiene algo que decirte" : ""}`} data-tip={`${a.name} · ${state}`} data-tip-pos="top" className="odock__item">
              <Avatar look={a.look} initial={initial} size={38} />
              <i className="odock__dot" data-on={a.active} aria-hidden />
              {w && <b className="odock__badge" aria-hidden>!</b>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const VERBS: { re: RegExp; list: string[] }[] = [
  { re: /venta|compr|cotiz/, list: ["cotizando", "escribiendo al cliente", "revisando precios"] },
  { re: /soporte|problema|ayuda/, list: ["resolviendo un caso", "escribiendo", "buscando la solución"] },
  { re: /agenda|cita|horario/, list: ["agendando citas", "revisando el calendario", "confirmando horarios"] },
];
const GENERIC = ["escribiendo", "revisando pedidos", "pensando la respuesta"];

/** What it is doing, in words that change every few seconds, with moving dots so you can tell it is alive. */
export function Activity({ a, reduced }: { a: Assistant; reduced: boolean }) {
  const [i, setI] = useState(() => Math.abs([...a.id].reduce((n, c) => n + c.charCodeAt(0), 0)) % 3);
  useEffect(() => {
    if (reduced) return;
    const t = window.setInterval(() => setI((v) => v + 1), 3800);
    return () => window.clearInterval(t);
  }, [reduced]);
  const list = VERBS.find((v) => v.re.test(`${a.role} ${a.task}`.toLowerCase()))?.list ?? GENERIC;
  return (
    <em className="oact">
      {list[i % list.length]}
      <span className="odots" aria-hidden>
        ...
      </span>
    </em>
  );
}
