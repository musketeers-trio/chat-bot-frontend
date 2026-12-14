import { ORDER_STATUS, isPending, type TraceEvent } from "@/lib/office-trace";
import { fmtAgo } from "../ui";

const KIND_LABEL: Record<TraceEvent["kind"], string> = { hire: "Contratación", edit: "Cambio", order: "Orden", remove: "Baja", office: "Oficina", reply: "Respuesta" };

/** Who did it: the part of the email before the @, so the list stays short. */
const who = (actor: string) => (actor.split("@")[0] || "Alguien");

const fullDate = (t: number) => new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" }).format(t);

/** One line of the history. `showName` is off inside a single assistant's card, where the name is already known. */
export function TraceRow({ e, showName = true, onClose }: { e: TraceEvent; showName?: boolean; onClose?: (id: string) => void }) {
  const st = e.status ? ORDER_STATUS[e.status] : null;
  return (
    <li className="grid gap-1 rounded-2xl border border-line bg-[var(--glass-solid)] px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-subtle">
        <span className="font-medium text-muted">{KIND_LABEL[e.kind]}</span>
        {showName && e.assistantName && <span>· {e.assistantName}</span>}
        <span>· {who(e.actor)}</span>
        <time dateTime={new Date(e.at).toISOString()} title={fullDate(e.at)}>
          · {fmtAgo(e.at)}
        </time>
        {st && (
          <span className="rounded-full border border-line px-2 py-px text-[11.5px] font-medium text-muted" data-tip={st.hint} data-tip-pos="top">
            {st.label}
          </span>
        )}
      </div>
      <p className="text-[14.5px] break-words">{e.kind === "order" ? <>Orden: {e.text}</> : e.text}</p>
      {onClose && isPending(e) && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="cbtn !h-8 !px-3 text-[13px]" onClick={() => onClose(e.id)}>
            Marcar como hecha
          </button>
          <span className="text-[12.5px] text-subtle">Mientras esté abierta, {e.assistantName || "el asistente"} se queda en su puesto.</span>
        </div>
      )}
    </li>
  );
}

/** The office's whole history, with an optional filter by assistant. */
export function TraceView({ events, assistants, filterId, onFilter, onClose }: { events: TraceEvent[]; assistants: { id: string; name: string }[]; filterId: string; onFilter: (id: string) => void; onClose?: (id: string) => void }) {
  const shown = filterId ? events.filter((e) => e.assistantId === filterId) : events;
  return (
    <section className="glass panel grid gap-4" aria-label="Historial de la oficina">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Historial</h2>
          <p className="text-sm text-muted">Cada cambio y cada orden, con quién lo hizo y cuándo.</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">Ver</span>
          <select className="input !h-9 !w-auto !py-1.5" value={filterId} onChange={(e) => onFilter(e.target.value)}>
            <option value="">Toda la oficina</option>
            {assistants.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-5 text-center text-sm text-muted">Aún no hay movimientos. Cada cambio y cada orden que des quedarán aquí.</p>
      ) : (
        <ol className="grid gap-2" aria-label="Movimientos, del más reciente al más antiguo">
          {shown.map((e) => (
            <TraceRow key={e.id} e={e} onClose={onClose} />
          ))}
        </ol>
      )}
    </section>
  );
}
