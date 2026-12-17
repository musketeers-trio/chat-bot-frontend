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
  /** The hub (Maker): a dark card */
  dark?: boolean;
  /** Not set up yet: dashed and see-through, reads as "add this" */
  ghost?: boolean;
  /** Small dot by the title: live (green), warn (amber), busy (animated) */
  state?: "live" | "warn" | "busy";
  /** Nodes with the same group move together when one of them is dragged */
  group?: string;
  /** 0..1, a thin bar under the card while something runs */
  progress?: number;
  badge?: string;
  /** Shows a connect handle: drag from it onto the piece it should connect to */
  port?: boolean;
  /** Which side the connect handle sits on (where its line leaves). Default: left. */
  portSide?: "left" | "right" | "top" | "bottom";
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
  /** Small × beside the pencil: disconnects */
  onRemove?: () => void;
  removeLabel?: string;
};

export type FlowLayout = {
  width: number;
  height: number;
  /** Height used to fit the view when the layout is taller than one screen (several groups) */
  fitHeight?: number;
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

/* Tile being dragged from the palette; the canvas runs its onPick when it is dropped there */
let draggedItem: PanelItem | null = null;
const setDragged = (i: PanelItem | null) => {
  draggedItem = i;
};
const getDragged = () => draggedItem;

/** Keeps a piece of the flow in view while panning (outside the component so the wheel handler can use it). */
function clampPan2(x: number, y: number, w: number, h: number, vw: number, vh: number) {
  const mx = w / 2 + vw / 2 - 80;
  const my = h / 2 + vh / 2 - 80;
  return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
}

export function FlowCanvas({
  layout,
  run,
  status,
  tools,
  label,
  corner,
  movable,
  onMove,
  onConnect,
  canConnect,
  onDropAt,
  anim,
  origin,
  onOrigin,
}: {
  layout: (narrow: boolean) => FlowLayout;
  /** Zoom transition between views (the caller swaps the layout in between) */
  anim?: "out" | "in" | "back-out" | "back-in" | null;
  origin?: { x: number; y: number };
  /** Where (in % of the canvas) the last piece was pressed: the zoom grows out of that point */
  onOrigin?: (x: number, y: number) => void;
  /** Pieces can be dragged around (saved through onMove) */
  /** A control pinned to the top-left of the canvas (for example, an app picker) */
  corner?: React.ReactNode;
  movable?: boolean;
  onMove?: (id: string, x: number, y: number) => void;
  /** A connect handle was released on a piece. Returns why it cannot be, or null when it was done. */
  onConnect?: (from: string, to: string) => string | null;
  canConnect?: (from: string, to: string) => boolean;
  /** A palette tile was dropped at this point of the canvas. Returns a message when it cannot be placed. */
  onDropAt?: (item: PanelItem, x: number, y: number) => string | null;
  run?: { label: string; onClick: () => void; busy?: boolean };
  status?: React.ReactNode;
  tools?: { label: string; icon: React.ReactNode; onClick: () => void }[];
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [wBox, setWBox] = useState(0);
  const [hBox, setHBox] = useState(0);
  const [hWin, setHWin] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [grab, setGrab] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [over, setOver] = useState(false);
  const [moving, setMoving] = useState<{ id: string; x: number; y: number } | null>(null);
  const [link, setLink] = useState<{ from: string; x: number; y: number; hit: string | null } | null>(null);
  const [notice, setNotice] = useState("");
  const noticeT = useRef(0);
  const suppress = useRef(false);
  const geo = useRef({ scale: 1, left: 0, top: 0 });
  const say = (m: string) => {
    setNotice(m);
    window.clearTimeout(noticeT.current);
    noticeT.current = window.setTimeout(() => setNotice(""), 3600);
  };
  useEffect(() => () => window.clearTimeout(noticeT.current), []);
  const uid = useId().replace(/:/g, "");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setWBox(el.clientWidth);
      setHBox(el.clientHeight);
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
    hWin && !narrow ? Math.max(0.6, (hWin - 300) / (L.fitHeight ?? L.height)) : Infinity;
  const fit = Math.min(1, fitW, fitH);
  const scale = fit * zoom;
  /* Pan + zoom. The plane is centered in the viewport; `pan` moves it from there. */
  const MIN_Z = 0.4;
  const MAX_Z = 2;
  const planeW = L.width * scale;
  const planeH = L.height * scale;
  const clampPan = (x: number, y: number, w: number, h: number) => clampPan2(x, y, w, h, wBox, hBox);
  /** Zoom keeping the point (cx, cy) of the viewport still. */
  const zoomAt = (next: number, cx: number, cy: number) => {
    const z = Math.max(MIN_Z, Math.min(MAX_Z, +next.toFixed(3)));
    if (z === zoom) return;
    const s2 = fit * z;
    const ox = wBox / 2 - planeW / 2 + pan.x;
    const oy = hBox / 2 - planeH / 2 + pan.y;
    const ux = (cx - ox) / scale;
    const uy = (cy - oy) / scale;
    const nx = cx - ux * s2 - (wBox / 2 - (L.width * s2) / 2);
    const ny = cy - uy * s2 - (hBox / 2 - (L.height * s2) / 2);
    setZoom(z);
    setPan(clampPan(nx, ny, L.width * s2, L.height * s2));
  };
  const zoomRef = useRef(zoomAt);
  useEffect(() => {
    zoomRef.current = zoomAt;
  });
  const panRef = useRef({ pan, planeW, planeH, wBox, hBox });
  useEffect(() => {
    panRef.current = { pan, planeW, planeH, wBox, hBox };
  });
  const zoomRef2 = useRef(zoom);
  useEffect(() => {
    zoomRef2.current = zoom;
  });
  // wheel: scroll moves around, Ctrl/⌘ (or a trackpad pinch) zooms where the pointer is
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        zoomRef.current(zoomRef2.current * Math.exp(-e.deltaY * 0.003), e.clientX - r.left, e.clientY - r.top);
      } else {
        const c = panRef.current;
        setPan(clampPan2(c.pan.x - e.deltaX, c.pan.y - e.deltaY, c.planeW, c.planeH, c.wBox, c.hBox));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const mvNode = moving ? L.nodes.find((n) => n.id === moving.id) : undefined;
  const mvDx = moving && mvNode ? moving.x - mvNode.x : 0;
  const mvDy = moving && mvNode ? moving.y - mvNode.y : 0;
  const byId = new Map(
    L.nodes.map((n) => {
      const follows = !!mvNode && (n.id === mvNode.id || (!!mvNode.group && n.group === mvNode.group));
      return [n.id, { ...n, ...(follows ? { x: Math.max(0, n.x + mvDx), y: Math.max(0, n.y + mvDy) } : {}), w: n.w ?? NODE_W, h: n.h ?? NODE_H }];
    }),
  );
  const canMove = !!movable && !narrow;
  useEffect(() => {
    geo.current = { scale, left: wBox / 2 - planeW / 2 + pan.x, top: hBox / 2 - planeH / 2 + pan.y };
  });
  const toPlane = (cx: number, cy: number) => {
    const r = box.current?.getBoundingClientRect();
    const g = geo.current;
    return { x: (cx - (r?.left ?? 0) - g.left) / g.scale, y: (cy - (r?.top ?? 0) - g.top) / g.scale };
  };
  const nodeAt = (pt: { x: number; y: number }, except: string) => {
    for (const n of byId.values()) if (n.id !== except && pt.x >= n.x && pt.x <= n.x + n.w && pt.y >= n.y && pt.y <= n.y + n.h) return n.id;
    return null;
  };
  function startMove(e: React.PointerEvent, id: string) {
    if (!canMove || e.button !== 0 || (e.target as HTMLElement).closest(".fport")) return;
    const n = byId.get(id);
    if (!n) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let last: { x: number; y: number } | null = null;
    const mv = (ev: PointerEvent) => {
      if (!last && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      const k = geo.current.scale || 1;
      last = { x: Math.max(0, Math.round(n.x + (ev.clientX - sx) / k)), y: Math.max(0, Math.round(n.y + (ev.clientY - sy) / k)) };
      setMoving({ id, ...last });
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      if (last) {
        suppress.current = true;
        window.setTimeout(() => (suppress.current = false), 0);
        onMove?.(id, last.x, last.y);
      }
      setMoving(null);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  }
  function startLink(e: React.PointerEvent, id: string) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const pt0 = toPlane(e.clientX, e.clientY);
    setLink({ from: id, ...pt0, hit: null });
    const mv = (ev: PointerEvent) => {
      const pt = toPlane(ev.clientX, ev.clientY);
      setLink({ from: id, ...pt, hit: nodeAt(pt, id) });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      const hit = nodeAt(toPlane(ev.clientX, ev.clientY), id);
      setLink(null);
      if (!hit) return say("Suelta la línea sobre la pieza a la que quieres conectarla.");
      const err = onConnect?.(id, hit);
      if (err) say(err);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  }

  return (
    <div
      className="flow"
      data-anim={anim || undefined}
      style={origin ? ({ "--zx": `${origin.x}%`, "--zy": `${origin.y}%` } as React.CSSProperties) : undefined}
      onClickCapture={(e) => {
        const n = (e.target as HTMLElement).closest(".fnode");
        const r = e.currentTarget.getBoundingClientRect();
        if (n && onOrigin && r.width && r.height) {
          const b = n.getBoundingClientRect();
          onOrigin(Math.round(((b.left + b.width / 2 - r.left) / r.width) * 100), Math.round(((b.top + b.height / 2 - r.top) / r.height) * 100));
        }
      }}
      data-drop={over ? "true" : undefined}
      aria-label={label}
      role="group"
      onDragOver={(e) => {
        if (!getDragged()) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!over) setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setOver(false);
      }}
      onDrop={(e) => {
        const it = getDragged();
        if (!it) return;
        e.preventDefault();
        setOver(false);
        setDragged(null);
        if (onDropAt && it.drop) {
          const pt = toPlane(e.clientX, e.clientY);
          const err = onDropAt(it, pt.x, pt.y);
          if (err) say(err);
        } else it.onPick();
      }}
    >
      {over && getDragged() && (
        <div className="flow__drop" aria-hidden>
          <span>Suelta para agregar «{getDragged()?.title}»</span>
        </div>
      )}
      <div
        ref={box}
        className="flow__viewport"
        data-grab={grab ? "true" : undefined}
        style={{ height: Math.min(Math.min(planeH, L.height * fit) + 32, hWin ? Math.max(380, hWin - 270) : 9999) }}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, [role=button], .fnode")) return;
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
          setGrab(true);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          drag.current = { ...d, x: e.clientX, y: e.clientY };
          setPan((p) => clampPan(p.x + dx, p.y + dy, planeW, planeH));
        }}
        onPointerUp={(e) => {
          if (drag.current?.id === e.pointerId) {
            drag.current = null;
            setGrab(false);
          }
        }}
        onPointerCancel={() => {
          drag.current = null;
          setGrab(false);
        }}
      >
        <div className="flow__stage">
          <div
            className="flow__plane"
            style={{
              width: L.width,
              height: L.height,
              left: wBox / 2 - planeW / 2 + pan.x,
              top: hBox / 2 - planeH / 2 + pan.y,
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
                const solid = !e.dashed;
                return (
                  <g key={i}>
                    {/* the key changes when the wire becomes solid, so a newly connected wire draws itself in */}
                    <path
                      key={`${e.from}>${e.to}:${solid ? "on" : "off"}`}
                      className={solid ? "flow__draw" : undefined}
                      pathLength={solid ? 1 : undefined}
                      d={r.d}
                      fill="none"
                      stroke={col}
                      strokeWidth="1.6"
                      strokeOpacity={e.dashed ? 0.55 : 0.9}
                      strokeDasharray={e.dashed ? "4 5" : undefined}
                      markerEnd={`url(#${uid}-a${i})`}
                    />
                    {solid && (
                      <path className="flow__live" d={r.d} fill="none" stroke={col} strokeWidth="1.6" strokeOpacity={0.7} strokeLinecap="round" />
                    )}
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
              {link && byId.get(link.from) && (() => {
                const a = byId.get(link.from)!;
                const side = a.portSide ?? "left";
                const x1 = side === "left" ? a.x : side === "right" ? a.x + a.w : a.x + a.w / 2;
                const y1 = side === "top" ? a.y : side === "bottom" ? a.y + a.h : a.y + a.h / 2;
                const cx = side === "left" ? -60 : side === "right" ? 60 : 0;
                const cy = side === "top" ? -60 : side === "bottom" ? 60 : 0;
                const ok = link.hit ? (canConnect ? canConnect(link.from, link.hit) : true) : null;
                return <path d={`M${x1} ${y1} C${x1 + cx} ${y1 + cy} ${link.x - cx} ${link.y - cy} ${link.x} ${link.y}`} fill="none" stroke={ok === false ? "#e5484d" : "var(--accent)"} strokeWidth="2.2" strokeDasharray="6 5" strokeLinecap="round" />;
              })()}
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
                  style={{ left: r.mx - (e.onRemove ? 13 : 0), top: r.my }}
                  onClick={e.onEdit}
                  aria-label={e.editLabel ?? "Editar conexión"}
                  data-tip={e.editLabel}
                  data-tip-pos="top"
                >
                  <IconPencil />
                </button>
              );
            })}
            {L.edges.map((e, i) => {
              const a = byId.get(e.from);
              const b = byId.get(e.to);
              if (!a || !b || !e.onRemove) return null;
              const r = route(a, b);
              return (
                <button
                  key={`x${i}`}
                  type="button"
                  className="flow__edit flow__edit--x"
                  style={{ left: r.mx + 13, top: r.my }}
                  onClick={e.onRemove}
                  aria-label={e.removeLabel ?? "Desconectar"}
                  data-tip={e.removeLabel ?? "Desconectar"}
                  data-tip-pos="top"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
                </button>
              );
            })}
            {[...byId.values()].map((n) => {
              const Tag = n.onClick ? "button" : "div";
              return (
                <Tag
                  key={n.id}
                  {...(n.onClick
                    ? { type: "button" as const, onClick: () => { if (!suppress.current) n.onClick?.(); } }
                    : {})}
                  aria-label={n.label}
                  className="fnode"
                  data-movable={canMove || undefined}
                  data-moving={moving?.id === n.id || undefined}
                  data-target={link && link.from !== n.id ? (link.hit === n.id ? (canConnect && !canConnect(link.from, n.id) ? "bad" : "ok") : undefined) : undefined}
                  onPointerDown={canMove ? (ev: React.PointerEvent) => startMove(ev, n.id) : undefined}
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
                  {n.port && !narrow && (
                    <span
                      className="fport"
                      data-side={n.portSide && n.portSide !== "left" ? n.portSide : undefined}
                      role="presentation"
                      data-tip="Arrastra hasta la pieza a la que quieres conectarla"
                      data-tip-pos="top"
                      onPointerDown={(ev) => startLink(ev, n.id)}
                    />
                  )}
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

      {corner && <div className="flow__corner">{corner}</div>}
      {notice && (
        <p className="flow__notice" role="status">
          {notice}
        </p>
      )}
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
              onClick={() => zoomAt(zoom - 0.15, wBox / 2, hBox / 2)}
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
              onClick={() => (setZoom(1), setPan({ x: 0, y: 0 }))}
              aria-label="Ajustar al espacio"
              data-tip="Volver a centrar y ajustar. Arrastra el fondo para moverte; Ctrl + rueda para acercar."
              data-tip-pos="top"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="flow__tool"
              onClick={() => zoomAt(zoom + 0.15, wBox / 2, hBox / 2)}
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
  /** Tiles: shows a small "+" (the item creates something new) */
  add?: boolean;
  /** What dropping it on the canvas means (the canvas hands it to onDropAt with the drop point) */
  drop?: { kind: string; value?: string };
  onPick: () => void;
};
export type PanelGroup = {
  id: string;
  title: string;
  /** Short name for the tab (tiles palette), shown next to the icon */
  short?: string;
  icon?: React.ReactNode;
  items: PanelItem[];
};

export function FlowPanel({
  groups,
  title,
  tiles,
}: {
  groups: PanelGroup[];
  title: string;
  /** Tool-style palette: icon tabs (one per group) and a grid of square tiles, instead of the grouped list */
  tiles?: boolean;
}) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState(groups[0]?.id ?? "");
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

  if (tiles) {
    const activeG = groups.find((g) => g.id === tab) ?? groups[0];
    const list = q ? shown.flatMap((g) => g.items) : (activeG?.items ?? []);
    return (
      <aside className="fpanel fpanel--tiles glass" aria-label={title}>
        <h2 className="sr-only">{title}</h2>
        <div className="ftabs" role="tablist" aria-label={title}>
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              className="ftab"
              aria-selected={!q && activeG?.id === g.id}
              aria-label={g.title}
              data-tip={g.title}
              data-tip-pos="bottom"
              onClick={() => {
                setQ("");
                setTab(g.id);
              }}
            >
              {g.icon}
              <span className="ftab__txt">{g.short ?? g.title}</span>
            </button>
          ))}
        </div>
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
        <div className="ftiles">
          {list.map((i) => (
            <button
              key={i.id}
              type="button"
              className="ftile"
              title={i.sub}
              draggable
              onDragStart={(e) => {
                setDragged(i);
                e.dataTransfer.effectAllowed = "copy";
                e.dataTransfer.setData("text/plain", i.title);
              }}
              onDragEnd={() => {
                setDragged(null);
              }}
              onClick={i.onPick}
              style={
                { "--tone": i.tone ?? "var(--accent)" } as React.CSSProperties
              }
            >
              {i.add && (
                <span className="ftile__add" aria-hidden>
                  +
                </span>
              )}
              <span className="ftile__icon">{i.icon}</span>
              <span className="ftile__name">{i.title}</span>
              {i.tag && <em className="ftile__tag">{i.tag}</em>}
            </button>
          ))}
        </div>
        {!list.length && <p className="fpanel__empty">Nada con “{q}”.</p>}
      </aside>
    );
  }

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

/* Big starter cards, with Maker peeking over the last one */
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
            {/* Maker peeks over the last card; when the cards slide in one row (tablet, phone) over the first, the one in view */}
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

/** The same header + form as SheetFrame, but docked in the page (the inspector of a workspace) instead of floating over it */
export function DockFrame({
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      <div className="sheet__head">
        <div className="flex items-start gap-3">
          <span
            className="sheet__av fdock__av"
            style={{
              color: tone,
              background: `color-mix(in oklab, ${tone} 13%, transparent)`,
            }}
            aria-hidden
          >
            {icon}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="sheet__title !text-[20px]">{title}</h2>
            <p className="mt-1 text-[13px] leading-snug text-muted">{sub}</p>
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
    </>
  );
}

/** What the inspector shows when nothing is selected: the steps to get Maker live, and the two actions under them */
export function DockSteps({
  cards,
  allDone,
  testing,
  onTest,
  onCode,
}: {
  cards: StartCard[];
  allDone: boolean;
  testing: boolean;
  onTest: () => void;
  onCode: () => void;
}) {
  const doneN = cards.filter((x) => x.done).length;
  return (
    <div className="fdock__col">
      <div className="fdock__top">
        <span className="fdock__logo" aria-hidden>
          M
        </span>
        <div className="min-w-0">
          <h2 className="fdock__h">Maker</h2>
          <p className="fdock__p">
            {allDone
              ? "Todo conectado. Prueba que llega."
              : `${doneN} de ${cards.length} pasos listos`}
          </p>
        </div>
      </div>
      <div className="fdock__body">
        <p className="fdock__label">Pasos para activar</p>
        <div className="fdock__list">
          {cards.map((k) => (
            <button
              key={k.id}
              type="button"
              className="fdock__step"
              data-done={k.done || undefined}
              onClick={k.onClick}
              style={{ "--tone": k.tone } as React.CSSProperties}
            >
              <span className="fdock__ico">{k.icon}</span>
              <span className="fdock__txt">
                <b>{k.title}</b>
                <em>{k.meta}</em>
              </span>
              {k.done && (
                <span className="fdock__ok" aria-label="Listo">
                  ✓
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="fdock__foot">
        <button type="button" className="cbtn" onClick={onCode}>
          Ver código
        </button>
        <button
          type="button"
          className="cbtn cbtn--primary"
          onClick={onTest}
          disabled={testing}
        >
          {testing ? "Probando…" : "Probar conexión"}
        </button>
      </div>
    </div>
  );
}
