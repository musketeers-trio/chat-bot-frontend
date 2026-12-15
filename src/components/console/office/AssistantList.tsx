import { CHANNELS, seatLabel, type Assistant, type OfficeConfig } from "@/lib/assistants";
import { Avatar } from "./Avatar";

/** The same office as a plain list: works with keyboard and screen readers, and on any device. */
export function AssistantList({ list, cfg, selectedId, onSelect, initial, waitingIds }: { list: Assistant[]; cfg: OfficeConfig; selectedId: string | null; onSelect: (id: string) => void; initial: string; waitingIds: Set<string> }) {
  return (
    <ul className="grid gap-2" aria-label="Asistentes de tu oficina">
      {list.map((a) => (
        <li key={a.id}>
          <button
            type="button"
            onClick={() => onSelect(a.id)}
            aria-current={a.id === selectedId ? "true" : undefined}
            className="flex w-full items-center gap-3 rounded-2xl border border-line bg-[var(--glass-solid)] px-3.5 py-3 text-left transition hover:bg-[var(--glass-strong)] aria-[current=true]:border-[var(--accent)] aria-[current=true]:shadow-[0_0_0_1px_var(--accent)]"
          >
            <Avatar look={a.look} initial={initial} size={44} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-[15px] font-semibold">{a.name}</span>
                <span className="otag otag--inline" data-on={a.active}>
                  <i aria-hidden />
                  {a.active ? "Activo" : "En pausa"}
                </span>
              </span>
              <span className="block truncate text-[13px] text-muted">
                {[a.role, CHANNELS[a.channel].label].filter(Boolean).join(" · ")}
              </span>
            </span>
            {waitingIds.has(a.id) && <span className="shrink-0 rounded-full bg-[#ef4444] px-2 py-0.5 text-[12px] font-medium text-white">Te toca</span>}
            <span className="hidden shrink-0 text-[13px] text-subtle sm:block">{seatLabel(cfg, a)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
