import { areaInfo, type Assistant, type FloorCfg, type OfficeConfig, type Seat, type ZoneId } from "@/lib/assistants";

/**
 * Where things are (metres). Shared by the 3D scene and the name tags drawn over it.
 * A floor is a plate. Its areas are blocks of desks (up to 3 side by side, then another row), and a
 * lounge strip at the front holds the pool and the café, where an assistant goes when it has nothing to do.
 * Every floor's plate is centred on its own origin, so a one-area floor is exactly the original 6-desk office.
 */
export const DX = 2.1;
export const DZ = 2.7;
/** Height of one floor of the tower */
export const FH = 5;
/** Depth of the lounge strip */
export const LOUNGE = 3;
/** Open strip in front of each office, where its people leave for the shared plaza */
export const FRONT = 1.4;
/** Street between the offices and the plaza */
export const STREET = 2.6;
/** Space between plates when every floor is shown at once */
export const GAP = 3.2;
export const PADX = 1.2;
export const PADT = 1.2;
export const AREA_GAP = 1.1;
export const ROW_GAP = 0.6;
export const PER_ROW = 3;
/** The assistants are drawn bigger than the furniture so their look can be seen */
export const PERSON = 1.3;
/** How far behind the desk the chair and the person sit */
export const SEAT = 0.85;
/** How deep a swimmer sinks, so only the upper body shows above the water */
export const SINK = -0.6;
export const MIN_W = 8.7;
/** The strip in front of the lounge where a floor's extra common areas (court, games…) sit, and the width of each */
export const EXTRA = 3.6;
export const ZW = 4.6;

/** "solo": one floor at a time, with the floors below as a tower. "all": every floor at once. */
export type View = { mode: "solo" | "all"; focus: number };
export const isShown = (floor: number, v: View) => v.mode === "all" || floor === v.focus;

export type Spot = { x: number; z: number };

/** Desks per row for an area: about 3:2, never more than 6 across. 6 desks is 3 x 2, like the first office. */
export const colsFor = (n: number) => Math.min(n, Math.min(6, Math.max(1, Math.ceil(Math.sqrt(n * 1.5)))));

export type AreaPlan = {
  id: string;
  name: string;
  floor: number;
  index: number;
  desks: number;
  cols: number;
  rows: number;
  /** Top-left of the block of desks, in plate coordinates */
  x0: number;
  z0: number;
  w: number;
  d: number;
  /** The aisle in front of this area's row group */
  laneZ: number;
  /** True when the aisle is the one that opens onto the lounge */
  direct: boolean;
};

export type FloorPlan = {
  index: number;
  name: string;
  w: number;
  d: number;
  areas: AreaPlan[];
  /** Aisle along the left edge that joins the lanes of every row of areas */
  corrX: number;
  /** Front edge of the plate and the lane that opens onto the lounge */
  zf: number;
  loungeLane: number;
  /** Only in the single-office view: where else the player can walk (the way out and the plaza), in this plate's coordinates */
  ext?: { rects: Rect[]; obst: Rect[]; pool: Rect | null; box: Rect };
};

export function planFloor(f: FloorCfg, index: number): FloorPlan {
  const groups: FloorCfg["areas"][] = [];
  for (let i = 0; i < f.areas.length; i += PER_ROW) groups.push(f.areas.slice(i, i + PER_ROW));
  const dims = groups.map((g) => {
    const as = g.map((a) => ({ cols: colsFor(a.desks), rows: Math.ceil(a.desks / colsFor(a.desks)) }));
    return { as, w: as.reduce((n, a) => n + a.cols * DX, 0) + (g.length - 1) * AREA_GAP, depth: Math.max(...as.map((a) => a.rows)) * DZ };
  });
  const w = Math.max(MIN_W, 2 * PADX + Math.max(...dims.map((g) => g.w)));
  const d = PADT + dims.reduce((n, g) => n + g.depth, 0) + (groups.length - 1) * ROW_GAP + 0.4 + FRONT;
  const areas: AreaPlan[] = [];
  let top = -d / 2 + PADT;
  let n = 0;
  groups.forEach((g, gi) => {
    let x = -dims[gi].w / 2;
    const laneZ = top + dims[gi].depth - 0.45;
    g.forEach((a, ai) => {
      const { cols, rows } = dims[gi].as[ai];
      areas.push({ id: a.id, name: a.name, floor: index, index: n++, desks: a.desks, cols, rows, x0: x, z0: top, w: cols * DX, d: rows * DZ, laneZ, direct: gi === groups.length - 1 });
      x += cols * DX + AREA_GAP;
    });
    top += dims[gi].depth + ROW_GAP;
  });
  return { index, name: f.name, w, d, areas, corrX: -w / 2 + 0.55, zf: d / 2, loungeLane: areas[areas.length - 1].laneZ };
}

/** Desk number `slot` of an area: where the desk is, and the aisle gap beside it. */
export function deskAt(ap: AreaPlan, slot: number): { x: number; z: number; gapX: number } {
  const col = slot % ap.cols;
  const row = Math.floor(slot / ap.cols);
  const x = ap.x0 + (col + 0.5) * DX;
  return { x, z: ap.z0 + 1.3 + row * DZ, gapX: col === ap.cols - 1 && ap.cols > 1 ? x - DX / 2 : x + DX / 2 };
}

/* ---------- the shared plaza: one place for the whole campus (pool, court, café…) ---------- */

export type PlazaId = "agua" | "cafe" | ZoneId;
/** One common area, centred at (x, z) of the world, with the size of its tile and the scale its art is drawn at */
export type PlazaItem = { id: PlazaId; x: number; z: number; w: number; d: number; s: number };
export type Plaza = { cx: number; cz: number; w: number; d: number; /** Where it starts (the edge facing the offices) */ top: number; items: PlazaItem[] };

const ITEM: Record<PlazaId, { w: number; d: number; s: number }> = {
  agua: { w: 9.2, d: 6.2, s: 1 },
  cafe: { w: 6, d: 3.6, s: 1.9 },
  cancha: { w: 8.4, d: 6.6, s: 1.8 },
  juegos: { w: 7.6, d: 5.8, s: 1.6 },
  jardin: { w: 7.6, d: 5.8, s: 1.6 },
  gym: { w: 7.6, d: 5.8, s: 1.6 },
};
export const PLAZA_MIN_W = 30;
const PLAZA_PAD = 1.6;
const ITEM_GAP = 2.6;

/** Lays the common areas out spread over the grass (staggered, with room between them), in rows no wider than `width`. Positions are relative to the plaza's centre. */
function planPlaza(commons: ZoneId[], width: number) {
  const ids: PlazaId[] = ["agua", "cafe", ...commons];
  const rows: PlazaId[][] = [[]];
  let used = 0;
  for (const id of ids) {
    const need = ITEM[id].w + (rows[rows.length - 1].length ? ITEM_GAP : 0);
    if (rows[rows.length - 1].length && used + need > width - 2 * PLAZA_PAD) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(id);
    used += need;
  }
  const rowW = rows.map((r) => r.reduce((n, id) => n + ITEM[id].w, 0) + (r.length - 1) * ITEM_GAP);
  const rowD = rows.map((r) => Math.max(...r.map((id) => ITEM[id].d)) + (r.length > 1 ? 1.8 : 0));
  const w = Math.max(width, Math.max(...rowW) + 2 * PLAZA_PAD);
  const d = 2 * PLAZA_PAD + rowD.reduce((n, v) => n + v, 0) + (rows.length - 1) * ITEM_GAP;
  const items: PlazaItem[] = [];
  let z = -d / 2 + PLAZA_PAD;
  rows.forEach((r, ri) => {
    let x = -rowW[ri] / 2 + (ri % 2 ? 1.2 : -1.2);
    r.forEach((id, i) => {
      const it = ITEM[id];
      items.push({ id, x: x + it.w / 2, z: z + rowD[ri] / 2 + (r.length > 1 ? (i % 2 ? 0.9 : -0.9) : 0), w: it.w, d: it.d, s: it.s });
      x += it.w + ITEM_GAP;
    });
    z += rowD[ri] + ITEM_GAP;
  });
  return { w, d, items };
}

/** A spot in a common area for the n-th assistant of the campus, so nobody stands on someone else. */
function plazaSpot(it: PlazaItem, n: number): Spot {
  if (it.id === "agua") {
    const c = n % 15;
    return { x: it.x + ((c % 5) - 2) * 1.5 + Math.floor(n / 15) * 0.1, z: it.z + (Math.floor(c / 5) - 1) * 1.3 };
  }
  if (it.id === "cafe") {
    const c = n % 6;
    return { x: it.x + ((c % 3) - 1) * 1.5 + Math.floor(n / 6) * 0.1, z: it.z + 1.4 + Math.floor(c / 3) * 0.7 };
  }
  const c = n % 8;
  return { x: it.x + ((c % 4) - 1.5) * 1.6 + Math.floor(n / 8) * 0.1, z: it.z + (Math.floor(c / 4) - 0.5) * 1.4 };
}

export type Layout = {
  view: View;
  plans: FloorPlan[];
  /** The floors drawn now */
  shown: number[];
  focus: number;
  origin: (floor: number) => Spot;
  plaza: Plaza;
  /** How the offices are laid out in the campus view (one column, one row when only one is shown) */
  grid: { cw: number; ch: number; cols: number; rows: number };
  /** What the camera has to fit */
  bounds: { cx: number; cz: number; w: number; d: number };
};

export function buildLayout(cfg: OfficeConfig, v: View): Layout {
  const plans = cfg.floors.map((f, i) => planFloor(f, i));
  const focus = Math.min(Math.max(0, v.focus), plans.length - 1);
  const view: View = { mode: v.mode, focus };
  const n = plans.length;
  const cw = Math.max(...plans.map((p) => p.w)) + GAP;
  const ch = Math.max(...plans.map((p) => p.d)) + GAP;
  const cols = n <= 3 ? n : Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const all = v.mode === "all";
  const origin = (floor: number): Spot => (all ? { x: ((floor % cols) - (cols - 1) / 2) * cw, z: (Math.floor(floor / cols) - (rows - 1) / 2) * ch } : { x: 0, z: 0 });
  const gridW = all ? cols * cw - GAP : plans[focus].w;
  const gridTop = all ? -(rows * ch - GAP) / 2 : -plans[focus].d / 2;
  const gridBottom = all ? (rows * ch - GAP) / 2 : plans[focus].d / 2;
  const pp = planPlaza(cfg.commons, Math.max(PLAZA_MIN_W, gridW));
  const top = gridBottom + STREET;
  const cz = top + pp.d / 2;
  const plaza: Plaza = { cx: 0, cz, w: pp.w, d: pp.d, top, items: pp.items.map((it) => ({ ...it, z: cz + it.z })) };
  const bottom = top + pp.d;
  if (!all) {
    const p = plans[focus];
    const pool = plaza.items.find((i) => i.id === "agua");
    const cafe = plaza.items.find((i) => i.id === "cafe");
    const gate: Rect = { x0: -1.8, x1: 1.8, z0: p.d / 2 - 0.5, z1: top + 0.5 };
    const field: Rect = { x0: plaza.cx - pp.w / 2, x1: plaza.cx + pp.w / 2, z0: top, z1: bottom };
    plans[focus] = {
      ...p,
      ext: {
        rects: [gate, field],
        obst: cafe ? [{ x0: cafe.x - 1.45 * cafe.s, x1: cafe.x + 1.45 * cafe.s, z0: cafe.z - 0.45 * cafe.s, z1: cafe.z + 0.45 * cafe.s }] : [],
        pool: pool ? { x0: pool.x - pool.w / 2 + 0.3, x1: pool.x + pool.w / 2 - 0.3, z0: pool.z - pool.d / 2 + 0.3, z1: pool.z + pool.d / 2 - 0.3 } : null,
        box: { x0: Math.min(-p.w / 2, field.x0), x1: Math.max(p.w / 2, field.x1), z0: -p.d / 2, z1: bottom },
      },
    };
  }
  const bounds = { cx: 0, cz: (gridTop + bottom) / 2, w: Math.max(gridW, pp.w) + 7, d: bottom - gridTop + 7 };
  return { view, plans, shown: all ? plans.map((p) => p.index) : [focus], focus, origin, plaza, grid: all ? { cw, ch, cols, rows } : { cw: 0, ch: 0, cols: 1, rows: 1 }, bounds };
}

/** Everything an assistant needs to know about where it can be, in world coordinates. */
export type Place = {
  floor: number;
  /** Where it sits when it has work */
  seat: Spot;
  /** The gap between desks it uses to leave and come back, the aisle in front of its row of areas, and the way to the lounge */
  gapX: number;
  laneZ: number;
  corrX: number;
  loungeLane: number;
  /** The aisle opens straight onto the lounge: no need to go round by the corridor */
  direct: boolean;
  /** Its own spot in each common area (so nobody stands on someone else) */
  spots: Record<string, Spot>;
  /** Every common area, in the order they are visited */
  zones: string[];
  /** From the front of its office to the street, and where the plaza starts (world z) */
  exit: Spot[];
  plazaTop: number;
  /** The pool: whoever walks in sinks to the waist */
  pool: { x0: number; x1: number; z0: number; z1: number };
  /** Changes when the assistant's desk or the view changes, so the scene can tell "moved house" from "walked" */
  sig: string;
};

export function placements(list: Assistant[], cfg: OfficeConfig, lay: Layout): Map<string, Place> {
  const out = new Map<string, Place>();
  const pz = lay.plaza;
  const pool = pz.items.find((i) => i.id === "agua");
  list.forEach((a, rank) => {
    const info = areaInfo(cfg, a.areaId);
    const floor = info?.floor ?? 0;
    const plan = lay.plans[floor];
    const ap = info && plan?.areas[info.areaIndex];
    if (!plan || !ap) return;
    const o = lay.origin(floor);
    const d = deskAt(ap, a.slot);
    const gapX = o.x + d.gapX;
    const corrX = o.x + plan.corrX;
    const exitX = ap.direct ? gapX : corrX;
    const exit: Spot[] = [{ x: exitX, z: o.z + plan.d / 2 + 0.5 }];
    const lastRow = lay.view.mode !== "all" || Math.floor(floor / lay.grid.cols) === lay.grid.rows - 1;
    if (!lastRow) {
      // Offices in the upper rows go along the street between rows, down the gap between columns, then to the plaza.
      const sz = o.z + lay.grid.ch / 2;
      const chx = o.x + lay.grid.cw / 2;
      exit.push({ x: exitX, z: sz }, { x: chx, z: sz }, { x: chx, z: pz.top - 0.6 });
    }
    out.set(a.id, {
      floor,
      seat: { x: o.x + d.x, z: o.z + d.z - SEAT },
      gapX,
      laneZ: o.z + ap.laneZ,
      corrX,
      loungeLane: o.z + plan.loungeLane,
      direct: ap.direct,
      spots: Object.fromEntries(pz.items.map((it) => [it.id, plazaSpot(it, rank)])),
      zones: pz.items.map((it) => it.id),
      exit,
      plazaTop: pz.top,
      pool: pool ? { x0: pool.x - pool.w / 2 + 0.3, x1: pool.x + pool.w / 2 - 0.3, z0: pool.z - pool.d / 2 + 0.3, z1: pool.z + pool.d / 2 - 0.3 } : { x0: 0, x1: 0, z0: 0, z1: 0 },
      sig: `${floor}|${ap.id}|${a.slot}|${lay.view.mode}|${plan.w.toFixed(1)}|${plan.d.toFixed(1)}|${pz.cz.toFixed(1)}|${pz.w.toFixed(1)}`,
    });
  });
  return out;
}

/** Where the "+ Contratar" button hangs: above a free desk. */
export function hireSpot(cfg: OfficeConfig, lay: Layout, seat: Seat): [number, number, number] | null {
  const info = areaInfo(cfg, seat.areaId);
  const ap = info && lay.plans[info.floor]?.areas[info.areaIndex];
  if (!info || !ap) return null;
  const o = lay.origin(info.floor);
  const d = deskAt(ap, seat.slot);
  return [o.x + d.x, 1.45, o.z + d.z - SEAT];
}

/** Where the names of the common areas hang (they are shared by the whole campus). */
export const zoneSpot = (zone: string, lay: Layout): [number, number, number] => {
  const it = lay.plaza.items.find((i) => i.id === zone);
  if (!it) return [0, 0.3, lay.plaza.cz];
  return zone === "cafe" ? [it.x, 1.9, it.z] : [it.x, 0.35, it.z + it.d / 2 - 0.1];
};

/** Where the name of an area hangs: at the middle of the back of its block. */
export const areaSpot = (floor: number, ap: AreaPlan, lay: Layout): [number, number, number] => {
  const o = lay.origin(floor);
  return [o.x + ap.x0 + ap.w / 2, 0.15, o.z + ap.z0 + 0.1];
};

/* ---------- walking around: where the person ("Tú") can go ---------- */

export type Rect = { x0: number; x1: number; z0: number; z1: number };

/** What blocks the way on a floor, in plate coordinates: each desk with its chair and the person seated there, and the café counter. */
export function obstacles(p: FloorPlan): Rect[] {
  const out: Rect[] = [];
  for (const ap of p.areas) {
    for (let s = 0; s < ap.desks; s++) {
      const d = deskAt(ap, s);
      out.push({ x0: d.x - 0.7, x1: d.x + 0.7, z0: d.z - 1.2, z1: d.z + 0.45 });
    }
  }
  if (p.ext) out.push(...p.ext.obst);
  return out;
}

export const PLAYER_R = 0.24;
export function blocked(p: FloorPlan, rects: Rect[], x: number, z: number): boolean {
  const inPlate = x >= -p.w / 2 + 0.35 && x <= p.w / 2 - 0.35 && z >= -p.d / 2 + 0.45 && z <= p.d / 2 - 0.35;
  const inExt = !!p.ext && p.ext.rects.some((r) => x >= r.x0 + 0.35 && x <= r.x1 - 0.35 && z >= r.z0 + 0.35 && z <= r.z1 - 0.35);
  if (!inPlate && !inExt) return true;
  for (const r of rects) if (x > r.x0 - PLAYER_R && x < r.x1 + PLAYER_R && z > r.z0 - PLAYER_R && z < r.z1 + PLAYER_R) return true;
  return false;
}

/** Moves by (dx, dz) and slides along whatever is in the way. */
export function slide(p: FloorPlan, rects: Rect[], x: number, z: number, dx: number, dz: number): Spot {
  let nx = x;
  let nz = z;
  if (!blocked(p, rects, x + dx, z)) nx = x + dx;
  if (!blocked(p, rects, nx, z + dz)) nz = z + dz;
  return { x: nx, z: nz };
}

const CELL = 0.3;

/** The way from one point to another around the desks (A* on a grid, then straightened). Empty when there is no way. */
export function findPath(p: FloorPlan, rects: Rect[], from: Spot, to: Spot): Spot[] {
  const bx = p.ext ? p.ext.box.x0 : -p.w / 2;
  const bz = p.ext ? p.ext.box.z0 : -p.d / 2;
  const cols = Math.ceil((p.ext ? p.ext.box.x1 - bx : p.w) / CELL) + 1;
  const rows = Math.ceil((p.ext ? p.ext.box.z1 - bz : p.d) / CELL) + 1;
  const toCell = (s: Spot) => ({ c: Math.min(cols - 1, Math.max(0, Math.round((s.x - bx) / CELL))), r: Math.min(rows - 1, Math.max(0, Math.round((s.z - bz) / CELL))) });
  const toSpot = (c: number, r: number): Spot => ({ x: c * CELL + bx, z: r * CELL + bz });
  const free = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) free[r * cols + c] = blocked(p, rects, toSpot(c, r).x, toSpot(c, r).z) ? 0 : 1;
  const nearestFree = (s: Spot) => {
    const o = toCell(s);
    if (free[o.r * cols + o.c]) return o;
    for (let k = 1; k < 30; k++)
      for (let dr = -k; dr <= k; dr++)
        for (let dc = -k; dc <= k; dc++) {
          const c = o.c + dc;
          const r = o.r + dr;
          if (Math.max(Math.abs(dr), Math.abs(dc)) === k && c >= 0 && r >= 0 && c < cols && r < rows && free[r * cols + c]) return { c, r };
        }
    return null;
  };
  const a = nearestFree(from);
  const b = nearestFree(to);
  if (!a || !b) return [];
  const idx = (c: number, r: number) => r * cols + c;
  const g = new Float32Array(cols * rows).fill(Infinity);
  const prev = new Int32Array(cols * rows).fill(-1);
  const closed = new Uint8Array(cols * rows);
  const h = (c: number, r: number) => {
    const dx = Math.abs(c - b.c);
    const dz = Math.abs(r - b.r);
    return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
  };
  const open: { i: number; f: number }[] = [{ i: idx(a.c, a.r), f: h(a.c, a.r) }];
  g[idx(a.c, a.r)] = 0;
  while (open.length) {
    let best = 0;
    for (let k = 1; k < open.length; k++) if (open[k].f < open[best].f) best = k;
    const cur = open.splice(best, 1)[0];
    if (closed[cur.i]) continue;
    closed[cur.i] = 1;
    const cc = cur.i % cols;
    const cr = Math.floor(cur.i / cols);
    if (cc === b.c && cr === b.r) break;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || !free[idx(nc, nr)]) continue;
        if (dr && dc && (!free[idx(cc + dc, cr)] || !free[idx(cc, cr + dr)])) continue; // no cutting corners
        const step = g[cur.i] + (dr && dc ? 1.414 : 1);
        if (step < g[idx(nc, nr)]) {
          g[idx(nc, nr)] = step;
          prev[idx(nc, nr)] = cur.i;
          open.push({ i: idx(nc, nr), f: step + h(nc, nr) });
        }
      }
  }
  const end = idx(b.c, b.r);
  if (prev[end] < 0 && end !== idx(a.c, a.r)) return [];
  const cells: Spot[] = [];
  for (let i = end; i >= 0; i = prev[i]) cells.push(toSpot(i % cols, Math.floor(i / cols)));
  cells.reverse();
  // Straighten: skip ahead to the farthest point still in a clear straight line.
  const clear = (s: Spot, t: Spot) => {
    const n = Math.ceil(Math.hypot(t.x - s.x, t.z - s.z) / 0.15);
    for (let k = 1; k < n; k++) if (blocked(p, rects, s.x + ((t.x - s.x) * k) / n, s.z + ((t.z - s.z) * k) / n)) return false;
    return true;
  };
  const path: Spot[] = [];
  let at = 0;
  while (at < cells.length - 1) {
    let far = cells.length - 1;
    while (far > at + 1 && !clear(cells[at], cells[far])) far--;
    path.push(cells[far]);
    at = far;
  }
  return path;
}
