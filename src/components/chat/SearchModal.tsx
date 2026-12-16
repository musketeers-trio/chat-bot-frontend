"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { highlight, searchConversations, type Conversation } from "@/lib/conversations";
import { useLiquidGlass } from "@/lib/liquid-glass";
import { IconSearch, IconX } from "../icons";

const ago = (t: number) => {
  const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000);
  return d <= 0 ? new Date(t).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" }) : d === 1 ? "Ayer" : d < 7 ? `Hace ${d} días` : new Date(t).toLocaleDateString("es", { day: "numeric", month: "short" });
};

/**
 * Search conversations: a floating glass window. Empty: your recent conversations.
 * Typing: matches in titles and messages. Arrows move, Enter opens, Escape closes.
 */
export function SearchModal({ conversations, activeId, onSelect, onClose }: { conversations: Conversation[]; activeId: string | null; onSelect: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useLiquidGlass(panel, { bezel: 22, depth: 28, extra: "blur(24px) saturate(1.8)" });

  const results = useMemo(
    () => (q.trim() ? searchConversations(conversations, q) : conversations.slice(0, 8).map((conv) => ({ conv, inTitle: false, snippet: null }))),
    [q, conversations],
  );
  const pick = Math.min(sel, Math.max(0, results.length - 1));

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => back?.focus?.();
  }, []);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${pick}"]`)?.scrollIntoView({ block: "nearest" });
  }, [pick]);

  const open = (id: string) => {
    onSelect(id);
    onClose();
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="smodal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        className="smodal__panel glass"
        role="dialog"
        aria-modal="true"
        aria-label="Buscar conversaciones"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setSel(Math.min(pick + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSel(Math.max(pick - 1, 0));
          } else if (e.key === "Enter" && results[pick]) {
            e.preventDefault();
            open(results[pick].conv.id);
          }
        }}
      >
        <div className="smodal__field">
          <IconSearch size={20} className="smodal__icon" />
          <input
            ref={input}
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            placeholder="Buscar en tus conversaciones…"
            aria-label="Buscar en tus conversaciones"
            aria-controls="smodal-list"
            aria-activedescendant={results[pick] ? `smodal-${results[pick].conv.id}` : undefined}
            className="smodal__input"
          />
          <button type="button" className="smodal__x" aria-label="Cerrar búsqueda" onClick={onClose}>
            <IconX size={15} />
          </button>
        </div>

        <p className="smodal__label">{q.trim() ? (results.length === 0 ? "Sin resultados" : results.length === 1 ? "1 conversación" : `${results.length} conversaciones`) : "Recientes"}</p>

        {results.length === 0 ? (
          <p className="smodal__empty">{q.trim() ? `No encontré “${q.trim()}” en tus conversaciones.` : "Aún no tienes conversaciones."}</p>
        ) : (
          <ul ref={list} id="smodal-list" className="smodal__list" role="listbox" aria-label="Conversaciones">
            {results.map(({ conv, snippet }, i) => {
              const t = highlight(conv.title, q);
              return (
                <li
                  key={conv.id}
                  id={`smodal-${conv.id}`}
                  role="option"
                  aria-selected={i === pick}
                  data-i={i}
                  data-active={conv.id === activeId || undefined}
                  className="smodal__item"
                  onMouseMove={() => i !== pick && setSel(i)}
                  onClick={() => open(conv.id)}
                >
                  <span className="smodal__title">
                    {t ? (
                      <>
                        {t.before}
                        <mark>{t.match}</mark>
                        {t.after}
                      </>
                    ) : (
                      conv.title
                    )}
                  </span>
                  <span className="smodal__when">{ago(conv.updatedAt)}</span>
                  {snippet && (
                    <span className="smodal__snip">
                      {snippet.before}
                      <mark>{snippet.match}</mark>
                      {snippet.after}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="smodal__keys" aria-hidden>
          <kbd>↑</kbd>
          <kbd>↓</kbd> para moverte · <kbd>Enter</kbd> para abrir · <kbd>Esc</kbd> para cerrar
        </p>
      </div>
    </div>,
    document.body,
  );
}
