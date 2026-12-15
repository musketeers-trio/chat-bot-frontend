"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLiquidGlass } from "@/lib/liquid-glass";
import { groupByDay, type Conversation } from "@/lib/conversations";
import { SearchModal } from "./SearchModal";
import { useSession } from "@/lib/auth";
import { useSettings } from "@/lib/settings";
import { BotAvatar } from "../character/Character";
import { IconHelp, IconPanel, IconPlus, IconSearch, IconTrash, IconX } from "../icons";
import { startTour } from "../Tour";

type Props = {
  conversations: Conversation[];
  activeId: string | null;
  open: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
};

const noop = () => () => {};
const startOfToday = () => new Date().setHours(0, 0, 0, 0);

// Tailwind variant for "sidebar collapsed, on desktop"
// (the mobile drawer is always expanded)
export function Sidebar({
  conversations,
  activeId,
  open,
  collapsed,
  onToggleCollapsed,
  onClose,
  onSelect,
  onNew,
  onDelete,
}: Props) {
  const now = useSyncExternalStore(noop, startOfToday, () => 0);
  const [{ name }] = useSettings();
  const session = useSession();
  const groups = groupByDay(conversations, now);
  const asideRef = useRef<HTMLElement>(null);
  const [searching, setSearching] = useState(false);

  // ⌘K / Ctrl+K anywhere, or "/" when not typing, opens the search window
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable='true']") !== null;
      const k = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      if (!k && !(e.key === "/" && !typing)) return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useLiquidGlass(asideRef, { bezel: 22, depth: 30, extra: "blur(14px) saturate(1.9)" });

  return (
    <>
      <div
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-black/40 backdrop-blur-sm transition-opacity lg:hidden ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <aside
        ref={asideRef}
        data-mini={collapsed}
        className={`group/side glass slide-in-left fixed inset-y-3 left-3 z-40 flex w-[280px] flex-col rounded-3xl p-3 transition-[transform,width] duration-300 ease-out lg:static lg:inset-auto lg:z-auto lg:h-full lg:translate-x-0 ${
          collapsed ? "lg:w-[76px]" : ""
        } ${open ? "translate-x-0" : "-translate-x-[calc(100%+24px)]"}`}
        aria-label="Historial de conversaciones"
        data-tour="history"
      >
        <div className="flex items-center justify-between gap-2 px-1.5 pt-1 pb-3 lg:group-data-[mini=true]/side:flex-col lg:group-data-[mini=true]/side:px-0">
          <div className="flex items-center gap-2.5">
            <BotAvatar size={30} />
            <span className="font-semibold tracking-tight lg:group-data-[mini=true]/side:hidden">
              {name}
            </span>
          </div>
          <div className="flex items-center gap-1 lg:group-data-[mini=true]/side:flex-col">
          <button
            type="button"
            onClick={() => setSearching(true)}
            className="grid size-9 place-items-center rounded-xl text-muted transition hover:bg-[var(--glass-strong)] hover:text-fg"
            aria-label="Buscar conversaciones"
            aria-keyshortcuts="Meta+K Control+K"
            data-tip="Buscar · ⌘K"
            data-tip-pos="bottom"
          >
            <IconSearch size={18} />
          </button>
          <button
            onClick={onToggleCollapsed}
            className="hidden size-9 place-items-center rounded-xl text-muted transition hover:bg-[var(--glass-strong)] hover:text-fg lg:grid"
            aria-label={
              collapsed ? "Expandir barra lateral" : "Colapsar barra lateral"
            }
            title={collapsed ? "Expandir" : "Colapsar"}
          >
            <IconPanel />
          </button>
          <button
            onClick={onClose}
            className="grid size-8 place-items-center rounded-full text-muted hover:text-fg lg:hidden"
            aria-label="Cerrar historial"
          >
            <IconX />
          </button>
          </div>
        </div>

        <button
          onClick={onNew}
          title="Nueva conversación"
          className="glass-pill mb-4 flex h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium lg:group-data-[mini=true]/side:px-0"
        >
          <IconPlus size={16} className="shrink-0" />
          <span className="truncate lg:group-data-[mini=true]/side:hidden">
            Nueva conversación
          </span>
        </button>

        <nav className="scrollbar-thin -mr-1 flex-1 overflow-x-hidden overflow-y-auto pr-1 lg:group-data-[mini=true]/side:invisible">
          {groups.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-subtle lg:group-data-[mini=true]/side:hidden">
              Aquí aparecerán tus conversaciones. Se guardan en este navegador.
            </p>
          )}
          {groups.map((g) => (
            <div key={g.label} className="mb-4">
              <p className="truncate px-3 pb-1.5 text-[11px] font-medium tracking-wider text-subtle uppercase lg:group-data-[mini=true]/side:px-0 lg:group-data-[mini=true]/side:text-center lg:group-data-[mini=true]/side:text-[9px]">
                {g.label}
              </p>
              <ul className="space-y-0.5">
                {g.items.map((c) => {
                  const isActive = c.id === activeId;
                  const usedVoice = c.messages.some((m) => m.via === "voice");
                  return (
                    <li key={c.id} className="group relative">
                      <button
                        onClick={() => onSelect(c.id)}
                        title={c.title}
                        className={`relative flex w-full items-center gap-2 rounded-full py-2 pr-9 pl-3.5 text-left text-sm transition ${
                          isActive
                            ? "bg-[var(--glass-strong)] font-medium text-fg shadow-[inset_0_0_0_1px_var(--glass-border),0_4px_14px_-8px_rgba(10,20,48,.25)]"
                            : "text-muted hover:bg-[var(--glass-solid)] hover:text-fg"
                        }`}
                        aria-current={isActive ? "page" : undefined}
                      >
                        <span
                          aria-hidden
                          className={`absolute top-1/2 left-1 h-4 w-[3px] -translate-y-1/2 rounded-full bg-[var(--accent)] transition-opacity ${
                            isActive ? "opacity-100" : "opacity-0"
                          }`}
                        />
                        <span className="truncate">{c.title}</span>
                        {usedVoice && (
                          <span className="shrink-0 rounded-full border border-line px-1.5 text-[10px] leading-4 text-subtle">
                            voz
                          </span>
                        )}
                      </button>
                      <button
                        onClick={() => onDelete(c.id)}
                        className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-subtle opacity-0 transition group-hover:opacity-100 hover:text-[var(--danger)] focus:opacity-100 "
                        aria-label={`Eliminar “${c.title}”`}
                      >
                        <IconTrash size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {searching && (
          <SearchModal
            conversations={conversations}
            activeId={activeId}
            onClose={() => setSearching(false)}
            onSelect={(id) => onSelect(id)}
          />
        )}

        {session && (
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-line px-3 pt-3 lg:group-data-[mini=true]/side:hidden">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium">{session.company || "Mi cuenta"}</p>
              <p className="truncate text-[11px] text-subtle">{session.email}</p>
            </div>
            <button
              onClick={() => {
                onClose();
                startTour();
              }}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition hover:bg-[var(--glass-solid)] hover:text-fg"
              aria-label="Ver el recorrido del chat"
              data-tip="¿Perdido? Ver el recorrido"
              data-tip-pos="top"
              data-tip-align="end"
              data-tour="help"
            >
              <IconHelp size={19} />
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
