"use client";

import { useEffect, useId, useRef, useState } from "react";
import { IconX } from "../icons";
import { Sheet } from "./ui";

/* A flow canvas, like the automation tools: each connection is a node, lines
   show what feeds what, a pencil on each line opens its settings, a side panel
   adds new pieces and a bottom bar runs a test and zooms. Laid out by the
   caller for a wide or a narrow (phone) canvas. */

export type FlowNode = {
  id: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  title: string;
  sub?: string;
  icon: React.ReactNode;
  /** Tint of the card and its icon (any CSS color) */
  tone: string;
  /** The hub (Musk): a dark card */
  dark?: boolean;
  /** Not set up yet: dashed and see-through, reads as "add this" */
  ghost?: boolean;
  /** Small dot by the title: live (green), warn (amber), busy (animated) */
  state?: "live" | "warn" | "busy";
  /** 0..1, a thin bar under the card while something runs */
  progress?: number;
  badge?: string;
  onClick?: () => void;
  label?: string;
};

export type FlowEdge = {
  from: string;
  to: string;
  color?: string;
  /** Liquid running along the line */
  active?: boolean;
  dashed?: boolean;
  onEdit?: () => void;
  editLabel?: string;
};

export type FlowLayout = {
  width: number;
  height: number;
  nodes: FlowNode[];
  edges: FlowEdge[];
};

const NODE_W = 168;
const NODE_H = 148;

function route(
  a: Required<Pick<FlowNode, "x" | "y" | "w" | "h">>,
  b: Required<Pick<FlowNode, "x" | "y" | "w" | "h">>,
) {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = bc.x - ac.x;
  const dy = bc.y - ac.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const x1 = dx > 0 ? a.x + a.w : a.x;
    const x2 = dx > 0 ? b.x : b.x + b.w;
    const y1 = ac.y;
    const y2 = bc.y;
    const m = (x2 - x1) / 2;
    return {
      d: `M${x1} ${y1} C${x1 + m} ${y1} ${x2 - m} ${y2} ${x2} ${y2}`,
      mx: (x1 + x2) / 2,
      my: (y1 + y2) / 2,
      x1,
      y1,
      x2,
      y2,
      dir: dx > 0 ? 0 : 180,
    };
  }
  const y1 = dy > 0 ? a.y + a.h : a.y;
  const y2 = dy > 0 ? b.y : b.y + b.h;
  const x1 = ac.x;
  const x2 = bc.x;
  const m = (y2 - y1) / 2;
  return {
    d: `M${x1} ${y1} C${x1} ${y1 + m} ${x2} ${y2 - m} ${x2} ${y2}`,
    mx: (x1 + x2) / 2,
    my: (y1 + y2) / 2,
    x1,
    y1,
    x2,
    y2,
    dir: dy > 0 ? 90 : -90,
  };
}

const IconPencil = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
    <path d="m13.5 6.5 4 4" />
  </svg>
);

export function FlowCanvas({
  layout,
  run,
  status,
  tools,
  label,
}: {
  layout: (narrow: boolean) => FlowLayout;
  run?: { label: string; onClick: () => void; busy?: boolean };
  status?: React.ReactNode;
  tools?: { label: string; icon: React.ReactNode; onClick: () => void }[];
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [wBox, setWBox] = useState(0);
  const [hWin, setHWin] = useState(0);
  const [zoom, setZoom] = useState(1);
  const uid = useId().replace(/:/g, "");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setWBox(el.clientWidth);
      setHWin(window.innerHeight);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const narrow = wBox > 0 && wBox < 640;
  const L = layout(narrow);
  // fit the width, and on desktop the height too: the whole flow shows without scrolling
  const fitW = wBox ? (wBox - 32) / L.width : 1;
  const fitH =
    hWin && !narrow ? Math.max(0.6, (hWin - 300) / L.height) : Infinity;
  const fit = Math.min(1, fitW, fitH);
  const scale = fit * zoom;
  const byId = new Map(
    L.nodes.map((n) => [n.id, { ...n, w: n.w ?? NODE_W, h: n.h ?? NODE_H }]),
  );

  return (
    <div className="flow" aria-label={label} role="group">
      <div ref={box} className="flow__viewport">
        <div
          className="flow__stage"
          style={{ width: L.width * scale, height: L.height * scale }}
        >
          <div
            className="flow__plane"
            style={{
              width: L.width,
              height: L.height,
              transform: `scale(${scale})`,
            }}
          >
            <svg
              className="flow__wires"
              width={L.width}
              height={L.height}
              aria-hidden
            >
              <defs>
                {L.edges.map((e, i) => (
                  <marker
                    key={i}
                    id={`${uid}-a${i}`}
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path
                      d="M1 1 9 5 1 9"
                      fill="none"
                      stroke={e.color ?? "var(--muted)"}
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </marker>
                ))}
              </defs>
              {L.edges.map((e, i) => {
                const a = byId.get(e.from);
                const b = byId.get(e.to);
                if (!a || !b) return null;
                const r = route(a, b);
                const col = e.color ?? "var(--muted)";
                return (
                  <g key={i}>
                    <path
                      d={r.d}
                      fill="none"
                      stroke={col}
                      strokeWidth="1.6"
                      strokeOpacity={e.dashed ? 0.55 : 0.9}
                      strokeDasharray={e.dashed ? "4 5" : undefined}
                      markerEnd={`url(#${uid}-a${i})`}
                    />
                    {e.active && (
                      <path
                        className="flow__juice"
                        d={r.d}
                        fill="none"
                        stroke={col}
                        strokeWidth="3.2"
                        strokeLinecap="round"
                      />
                    )}
                    <circle
                      cx={r.x1}
                      cy={r.y1}
                      r="3.2"
                      fill="var(--glass-solid)"
                      stroke={col}
                      strokeWidth="1.6"
                    />
                  </g>
                );
              })}
            </svg>
            {L.edges.map((e, i) => {
              const a = byId.get(e.from);
              const b = byId.get(e.to);
              if (!a || !b || !e.onEdit) return null;
              const r = route(a, b);
              return (
                <button
                  key={`e${i}`}
                  type="button"
                  className="flow__edit"
                  style={{ left: r.mx, top: r.my }}
                  onClick={e.onEdit}
                  aria-label={e.editLabel ?? "Editar conexión"}
                  data-tip={e.editLabel}
                  data-tip-pos="top"
                >
                  <IconPencil />
                </button>
              );
            })}
            {[...byId.values()].map((n) => {
              const Tag = n.onClick ? "button" : "div";
              return (
                <Tag
                  key={n.id}
                  {...(n.onClick
                    ? { type: "button" as const, onClick: n.onClick }
                    : {})}
                  aria-label={n.label}
                  className="fnode"
                  data-dark={n.dark || undefined}
                  data-ghost={n.ghost || undefined}
                  style={
                    {
                      left: n.x,
                      top: n.y,
                      width: n.w,
                      height: n.h,
                      "--tone": n.tone,
                    } as React.CSSProperties
                  }
                >
                  {n.badge && <span className="fnode__badge">{n.badge}</span>}
                  <span className="fnode__icon">{n.icon}</span>
                  <span className="fnode__title">
                    {n.state && (
                      <i className="fnode__dot" data-s={n.state} aria-hidden />
                    )}
                    {n.title}
                  </span>
                  {n.sub && <span className="fnode__sub">{n.sub}</span>}
                  {n.progress !== undefined && (
                    <span className="fnode__bar" aria-hidden>
                      <i
                        style={{ width: `${Math.max(4, n.progress * 100)}%` }}
                      />
                    </span>
                  )}
                </Tag>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flow__bar">
        {run && (
          <button
            type="button"
            className="flow__run"
            onClick={run.onClick}
            disabled={run.busy}
          >
            <span className="flow__play" aria-hidden>
              {run.busy ? (
                <span className="goo-dots" />
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.4-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5Z" />
                </svg>
              )}
            </span>
            {run.label}
          </button>
        )}
        {status && (
          <p className="flow__status" role="status">
            {status}
          </p>
        )}
        <div className="flow__tools">
          {tools?.map((t) => (
            <button
              key={t.label}
              type="button"
              className="flow__tool"
              onClick={t.onClick}
              aria-label={t.label}
              data-tip={t.label}
              data-tip-pos="top"
            >
              {t.icon}
            </button>
          ))}
          <span className="flow__zoom">
            <button
              type="button"
              className="flow__tool"
              onClick={() =>
                setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))
              }
              aria-label="Alejar"
              data-tip="Alejar"
              data-tip-pos="top"
              data-tip-align="end"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden
              >
                <path d="M5 12h14" />
              </svg>
            </button>
            <button
              type="button"
              className="flow__pct"
              onClick={() => setZoom(1)}
              aria-label="Ajustar al espacio"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="flow__tool"
              onClick={() =>
                setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))
              }
              aria-label="Acercar"
              data-tip="Acercar"
              data-tip-pos="top"
              data-tip-align="end"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden
              >
                <path d="M5 12h14M12 5v14" />
              </svg>
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

/* Side panel: everything that can be added, grouped and searchable */
export type PanelItem = {
  id: string;
  title: string;
  sub: string;
  icon: React.ReactNode;
  tone?: string;
  tag?: string;
  onPick: () => void;
};
export type PanelGroup = { id: string; title: string; items: PanelItem[] };

export function FlowPanel({
  groups,
  title,
}: {
  groups: PanelGroup[];
  title: string;
}) {
  const [q, setQ] = useState("");
  // Beside the canvas (wide screens) every group is open; under it (tablet, phone) they start
  // folded, so the panel is a short list of headings instead of a long scroll
  const [closed, setClosed] = useState<Record<string, boolean>>(() =>
    typeof window !== "undefined" && window.innerWidth < 1180
      ? Object.fromEntries(groups.map((g) => [g.id, true]))
      : {},
  );
  const fold = (s: string) =>
    s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const shown = groups
    .map((g) => ({
      ...g,
      items: q
        ? g.items.filter((i) =>
            fold(`${i.title} ${i.sub} ${g.title}`).includes(fold(q)),
          )
        : g.items,
    }))
    .filter((g) => g.items.length);

  return (
    <aside className="fpanel glass" aria-label={title}>
      <label className="fpanel__search">
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span className="sr-only">Buscar</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar"
        />
      </label>
      <h2 className="fpanel__title">{title}</h2>
      <div className="fpanel__groups">
        {shown.map((g) => {
          const open = q ? true : !closed[g.id];
          return (
            <section key={g.id} className="fpanel__group">
              <button
                type="button"
                className="fpanel__ghead"
                aria-expanded={open}
                onClick={() => setClosed((c) => ({ ...c, [g.id]: open }))}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="m9 6 6 6-6 6" />
                </svg>
                {g.title}
              </button>
              {open && (
                <ul className="fpanel__items">
                  {g.items.map((i) => (
                    <li key={i.id}>
                      <button
                        type="button"
                        className="fpanel__item"
                        onClick={i.onPick}
                      >
                        <span
                          className="fpanel__icon"
                          style={
                            {
                              "--tone": i.tone ?? "var(--accent)",
                            } as React.CSSProperties
                          }
                        >
                          {i.icon}
                        </span>
                        <span className="min-w-0">
                          <b>
                            {i.title}
                            {i.tag && <em>{i.tag}</em>}
                          </b>
                          <small>{i.sub}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
        {!shown.length && <p className="fpanel__empty">Nada con “{q}”.</p>}
      </div>
    </aside>
  );
}

/* Big starter cards, with Musk peeking over the last one */
export type StartCard = {
  id: string;
  icon: React.ReactNode;
  tone: string;
  title: string;
  meta: string;
  done?: boolean;
  onClick: () => void;
};

export function StartCards({
  cards,
  musk,
}: {
  cards: StartCard[];
  musk: React.ReactNode;
}) {
  return (
    <div className="starts-host">
      <div
        className="starts"
        style={{ "--n": cards.length } as React.CSSProperties}
      >
        {cards.map((c, i) => (
          <div key={c.id} className="starts__cell">
            {/* Musk peeks over the last card; when the cards slide in one row (tablet, phone) over the first, the one in view */}
            {i === cards.length - 1 && (
              <span className="starts__musk">{musk}</span>
            )}
            {i === 0 && (
              <span className="starts__musk starts__musk--first" aria-hidden>
                {musk}
              </span>
            )}
            <button
              type="button"
              className="start glass"
              onClick={c.onClick}
              style={{ "--tone": c.tone } as React.CSSProperties}
            >
              <span className="start__icon">{c.icon}</span>
              <span className="start__title">{c.title}</span>
              <span className="start__meta">
                {c.done && (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                )}
                {c.meta}
              </span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A side sheet with a header (icon, title, one line, close) and the form under it */
export function SheetFrame({
  title,
  sub,
  icon,
  tone,
  onClose,
  children,
}: {
  title: string;
  sub: string;
  icon: React.ReactNode;
  tone: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Sheet label={title} onClose={onClose}>
      <div className="sheet__head">
        <div className="flex items-start gap-3.5">
          <span
            className="sheet__av"
            style={{
              color: tone,
              background: `color-mix(in oklab, ${tone} 13%, transparent)`,
            }}
            aria-hidden
          >
            {icon}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="sheet__title !text-[24px]">{title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{sub}</p>
          </div>
          <button
            type="button"
            className="cpwin__x shrink-0"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <IconX size={16} />
          </button>
        </div>
      </div>
      <div className="sheet__body sheet__body--form">{children}</div>
    </Sheet>
  );
}
