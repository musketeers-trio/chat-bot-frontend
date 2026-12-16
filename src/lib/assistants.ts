"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { logEvent } from "./office-trace";
import { TONES as TONE_LABELS, type Tone } from "./settings";

/**
 * The company's office: one assistant per "employee". The company says what each one does, where it
 * works and how it looks; the office puts it at the next free desk on its own.
 *
 * PROVISIONAL STORAGE: the backend has no assistants yet (see docs/backend-pending.md, section "Oficina").
 * Until it does, the list lives in this browser, one list per company, so two companies sharing a
 * computer never see each other's assistants. Nothing sensitive goes in here: no keys, no secrets.
 * When the endpoints exist only `read`/`write` below change; the screens keep using the same hook.
 */

/** Extra common areas a floor can have, besides the pool and the café every floor has. */
export const ZONE_IDS = ["cancha", "juegos", "jardin", "gym"] as const;
export type ZoneId = (typeof ZONE_IDS)[number];
export const ZONES: Record<ZoneId, { label: string; hint: string }> = {
  cancha: { label: "Cancha", hint: "Baloncesto y fútbol" },
  juegos: { label: "Sala de juegos", hint: "Ping pong y puffs" },
  jardin: { label: "Jardín", hint: "Árboles y una banca" },
  gym: { label: "Gimnasio", hint: "Tapetes y pesas" },
};
/** The name of a resting place in this scenery: the café and pool change with it, the others do not. */
export const restLabel = (env: Env, r: Rest) => (r === "cafe" || r === "agua" ? ENVS[env][r] : ZONES[r].label);
export const isZone = (v: unknown): v is ZoneId => typeof v === "string" && (ZONE_IDS as readonly string[]).includes(v);

export type Rest = "cafe" | "agua" | ZoneId;
export type Channel = "web" | "whatsapp" | "interno";

export const CHANNELS: Record<Channel, { label: string; hint: string }> = {
  web: { label: "Web", hint: "Atiende en el chat de tu sitio" },
  whatsapp: { label: "WhatsApp", hint: "Atiende por mensajes de WhatsApp" },
  interno: { label: "Equipo", hint: "Ayuda a tu equipo por dentro" },
};

/** Hair, clothes and extras. Everything is a short list so the card stays quick to use. */
export type HairStyle = "corto" | "largo" | "afro" | "mohicano" | "mono" | "coletas" | "calvo";
export const HAIR_STYLES: Record<HairStyle, string> = { corto: "Corto", largo: "Largo", afro: "Afro", mohicano: "Mohicano", mono: "Moño", coletas: "Coletas", calvo: "Calvo" };
export type ShirtStyle = "camiseta" | "saco" | "buzo" | "overol" | "bata";
export const SHIRT_STYLES: Record<ShirtStyle, string> = { camiseta: "Camiseta", saco: "Saco y corbata", buzo: "Buzo", overol: "Overol", bata: "Bata" };
export type Hat = "none" | "gorra" | "sombrero" | "corona" | "antenas";
export const HATS: Record<Hat, string> = { none: "Nada", gorra: "Gorra", sombrero: "Sombrero", corona: "Corona", antenas: "Antenas" };
export type Eyes = "none" | "gafas" | "sol";
export const EYES: Record<Eyes, string> = { none: "Nada", gafas: "Gafas", sol: "Gafas de sol" };

export const SKINS = ["#f6d5b8", "#e8b992", "#c98d63", "#9a6540", "#6b4328"];
export const HAIRS = ["#1c1917", "#4a2c1a", "#8a5a2b", "#d9a441", "#b4421a", "#a8b0bd", "#2563eb", "#db2777", "#16a34a"];
export const SHIRTS = ["#1951fc", "#0ea5e9", "#7c3aed", "#e11d48", "#f97316", "#16a34a", "#0d9488", "#334155"];
export const PANTS = ["#2b3340", "#1e3a8a", "#6b7280", "#7c2d12", "#e2e8f0", "#14532d"];

export type Look = { skin: string; hair: string; hairStyle: HairStyle; shirt: string; shirtStyle: ShirtStyle; pants: string; hat: Hat; eyes: Eyes; headset: boolean; scarf: boolean; logo: boolean };

export type Assistant = {
  id: string;
  name: string;
  /** Short label such as "Ventas"; free text */
  role: string;
  /** One sentence: what this assistant does */
  task: string;
  /** Optional longer guidance: what it should and should not do */
  instructions: string;
  channel: Channel;
  tone: Tone;
  /** "" = the platform default voice */
  voiceId: string;
  look: Look;
  /** Active assistants answer and sit at their desk; paused ones have nothing to do and go to rest */
  active: boolean;
  /** Where it goes when it is paused */
  rest: Rest;
  /** Where it sits: an area of a floor and a desk number inside it. Chosen at hiring; it never moves on its own. */
  areaId: string;
  slot: number;
  createdAt: number;
};

/* ---------- the building: floors, areas and desks ---------- */

/** A floor can have up to 6 areas; an area up to 24 desks; a building up to 12 floors. */
export const MAX_FLOORS = 12;
export const MAX_AREAS = 6;
export const MAX_DESKS = 24;
export type Area = { id: string; name: string; desks: number };
export type FloorCfg = { name: string; areas: Area[]; zones?: ZoneId[]; /** The app (key) this floor belongs to */ appId?: string; /** This floor's own scenery (missing: the office's) */ env?: Env };
export type Seat = { areaId: string; slot: number };

export const ENV_IDS = ["coworking", "loft", "parque", "oficina", "campo", "playa", "selva", "desierto", "nieve", "navidad", "mar", "espacio", "dulces", "castillo", "neon"] as const;
export type Env = (typeof ENV_IDS)[number];
/** `cafe` and `agua` are the two common areas where an assistant spends its free time; each scenery names them its own way. */
export const ENVS: Record<Env, { label: string; hint: string; dot: string; cafe: string; agua: string }> = {
  coworking: { label: "Coworking abierto", hint: "Mesas compartidas, plantas y sin muros", dot: "#d9a86a", cafe: "Zona de café", agua: "Piscina" },
  loft: { label: "Loft creativo", hint: "Ladrillo, lámparas y puffs de colores", dot: "#b4572f", cafe: "Barra de café", agua: "Piscina" },
  parque: { label: "Parque", hint: "Pasto, árboles, bancas y un caminito", dot: "#74c365", cafe: "Kiosco de café", agua: "Lago" },
  oficina: { label: "Oficina", hint: "Escritorios, ventanas y plantas", dot: "#8d96a6", cafe: "Zona de café", agua: "Piscina de la terraza" },
  campo: { label: "Campo", hint: "Pasto, cerca, granero y árboles", dot: "#5cb94a", cafe: "Quiosco de café", agua: "Estanque" },
  playa: { label: "Playa", hint: "Arena, palmeras y sombrilla", dot: "#f0d48a", cafe: "Chiringuito", agua: "El mar" },
  selva: { label: "Selva", hint: "Árboles gigantes, helechos y un tótem", dot: "#2f8f4a", cafe: "Cabaña de jugos", agua: "Laguna" },
  desierto: { label: "Desierto", hint: "Pirámide, cactus y un oasis", dot: "#e0b878", cafe: "Tienda de té", agua: "Oasis" },
  nieve: { label: "Nieve", hint: "Pinos, iglú y muñeco de nieve", dot: "#bcd7ee", cafe: "Chocolate caliente", agua: "Jacuzzi termal" },
  navidad: { label: "Navidad", hint: "Árbol, regalos y nieve", dot: "#dc2626", cafe: "Puesto de galletas", agua: "Lago helado" },
  mar: { label: "Fondo del mar", hint: "Corales, algas y un cofre", dot: "#2b8fb8", cafe: "Cafetería coral", agua: "Cueva de burbujas" },
  espacio: { label: "Luna", hint: "Cráteres, cohete y un OVNI", dot: "#6d28d9", cafe: "Bar lunar", agua: "Piscina sin gravedad" },
  dulces: { label: "Dulces", hint: "Paletas, donas y cupcakes", dot: "#ff8fb8", cafe: "Heladería", agua: "Piscina de gelatina" },
  castillo: { label: "Castillo", hint: "Torres, antorchas y un foso", dot: "#9aa3b2", cafe: "Taberna", agua: "Foso" },
  neon: { label: "Neón", hint: "Ciudad de noche con luces", dot: "#d946ef", cafe: "Bar de ramen", agua: "Piscina de neón" },
};
/** For the selector: sceneries grouped by mood. */
export const ENV_GROUPS: { label: string; ids: Env[] }[] = [
  { label: "Para trabajar", ids: ["coworking", "loft", "parque", "oficina", "campo"] },
  { label: "Naturaleza", ids: ["playa", "selva", "desierto", "nieve", "mar"] },
  { label: "Más locos", ids: ["espacio", "dulces", "castillo", "neon", "navidad"] },
];
/** `commons`: the common areas (court, games…) the whole company shares; every office has the same ones. */
export type OfficeConfig = { env: Env; floors: FloorCfg[]; commons: ZoneId[] };
export const DEFAULT_COMMONS: ZoneId[] = ["cancha"];
/** The first version had a number of floors with 6 desks each: those become floors with one area "m<N>". */
export const DEFAULT_CONFIG: OfficeConfig = { env: "coworking", commons: DEFAULT_COMMONS, floors: [{ name: "Piso 1", areas: [{ id: "m0", name: "Oficina", desks: 6 }] }] };

/* ---------- starting points ---------- */

export const ROLES: { id: string; label: string; task: string; channel: Channel }[] = [
  { id: "atencion", label: "Atención al cliente", task: "Responde las dudas de tus clientes sobre productos, pedidos y horarios.", channel: "web" },
  { id: "ventas", label: "Ventas", task: "Atiende a quien quiere comprar, resuelve sus dudas y pasa el contacto a tu equipo.", channel: "whatsapp" },
  { id: "soporte", label: "Soporte", task: "Ayuda a resolver problemas con tu producto, paso a paso.", channel: "web" },
  { id: "agenda", label: "Agenda y citas", task: "Propone horarios, confirma citas y recuerda a la persona la fecha.", channel: "whatsapp" },
  { id: "equipo", label: "Equipo interno", task: "Ayuda a tu equipo a encontrar procesos y respuestas internas.", channel: "interno" },
];

const NAMES = ["Sofía", "Mateo", "Valeria", "Andrés", "Camila", "Julián", "Daniela", "Santiago", "Laura", "Nicolás", "Isabela", "Felipe", "Mariana", "Tomás", "Paula", "Sebastián", "Lucía", "Emilio", "Renata", "Gael", "Antonia", "Bruno", "Elena", "Iván"];

/** A friendly name nobody in the office has yet. `skip` lets the person ask for "otro". */
export function suggestName(taken: string[], skip = 0): string {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  const free = NAMES.filter((n) => !used.has(n.toLowerCase()));
  const pool = free.length ? free : NAMES;
  return pool[skip % pool.length];
}

/** The same look for a given name, so a new hire is never blank and never a coin flip at render time. */
export function lookFor(seed: string, shirt?: string): Look {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pick = <T,>(list: T[], salt: number) => list[(h >>> salt) % list.length];
  // One accessory at most: a new hire looks tidy, and the person adds the fun on top.
  const extra = pick<"none" | "gafas" | "gorra" | "audifonos">(["none", "none", "none", "gafas", "gorra", "audifonos"], 9);
  return {
    skin: pick(SKINS, 0),
    hair: pick(HAIRS.slice(0, 6), 3),
    hairStyle: pick<HairStyle>(["corto", "largo", "corto", "mono", "coletas", "corto", "mohicano"], 5),
    shirt: shirt ?? pick(SHIRTS, 6),
    shirtStyle: pick<ShirtStyle>(["camiseta", "camiseta", "saco", "buzo", "camiseta", "overol"], 8),
    pants: pick(PANTS, 11),
    hat: extra === "gorra" ? "gorra" : "none",
    eyes: extra === "gafas" ? "gafas" : "none",
    headset: extra === "audifonos",
    scarf: false,
    logo: true,
  };
}

/* ---------- where things are: pure helpers over the config and the list ---------- */

/** The scenery of a floor: its own, or the office's */
export const envOf = (cfg: OfficeConfig, floor: number): Env => cfg.floors[floor]?.env ?? cfg.env;
export const seatKey = (s: Seat) => `${s.areaId}:${s.slot}`;
export const totalDesks = (cfg: OfficeConfig) => cfg.floors.reduce((n, f) => n + f.areas.reduce((m, a) => m + a.desks, 0), 0);

export function areaInfo(cfg: OfficeConfig, areaId: string): { floor: number; areaIndex: number; area: Area } | null {
  for (let f = 0; f < cfg.floors.length; f++) {
    const i = cfg.floors[f].areas.findIndex((a) => a.id === areaId);
    if (i >= 0) return { floor: f, areaIndex: i, area: cfg.floors[f].areas[i] };
  }
  return null;
}
export const floorOfAssistant = (cfg: OfficeConfig, a: Pick<Assistant, "areaId">) => areaInfo(cfg, a.areaId)?.floor ?? 0;
export const seatOk = (cfg: OfficeConfig, s: Seat) => {
  const info = areaInfo(cfg, s.areaId);
  return !!info && Number.isInteger(s.slot) && s.slot >= 0 && s.slot < info.area.desks;
};

/** Every desk of the building, floor by floor, area by area. */
export function allSeats(cfg: OfficeConfig): (Seat & { floor: number })[] {
  const out: (Seat & { floor: number })[] = [];
  cfg.floors.forEach((f, floor) => f.areas.forEach((a) => { for (let slot = 0; slot < a.desks; slot++) out.push({ areaId: a.id, slot, floor }); }));
  return out;
}

/** Desks nobody has, in building order. `skip` leaves some out (the ones about to disappear). */
export function freeSeats(cfg: OfficeConfig, list: Pick<Assistant, "areaId" | "slot">[], skip?: (s: Seat) => boolean): (Seat & { floor: number })[] {
  const used = new Set(list.map(seatKey));
  return allSeats(cfg).filter((s) => !used.has(seatKey(s)) && !(skip && skip(s)));
}

export function seatLabel(cfg: OfficeConfig, s: Seat): string {
  const info = areaInfo(cfg, s.areaId);
  if (!info) return "sin puesto";
  const f = cfg.floors[info.floor];
  return [cfg.floors.length > 1 ? f.name : "", info.area.name, `puesto ${s.slot + 1}`].filter(Boolean).join(" · ");
}

export type Move = { id: string; name: string; from: Seat; to: Seat };
export type Vacate = { kind: "floor"; index: number } | { kind: "area"; areaId: string } | { kind: "resize"; areaId: string; desks: number };

/**
 * What it takes to empty some desks (a floor, an area, or the desks an area loses when it shrinks):
 * who sits there and whether free desks elsewhere can take them. Free desks in the same area come first,
 * then the same floor, then the nearest floors. Nobody is ever dropped: if they don't fit, `fits` is false.
 */
export function planVacate(cfg: OfficeConfig, list: Assistant[], op: Vacate): { there: Assistant[]; moves: Move[]; fits: boolean; free: number } {
  const gone = (s: Seat): boolean => {
    const info = areaInfo(cfg, s.areaId);
    if (!info) return true;
    if (op.kind === "floor") return info.floor === op.index;
    if (op.kind === "area") return s.areaId === op.areaId;
    return s.areaId === op.areaId && s.slot >= op.desks;
  };
  const there = list.filter((a) => gone(a));
  const homes = new Map(there.map((a) => [a.id, areaInfo(cfg, a.areaId)]));
  const free = freeSeats(cfg, list, gone);
  const taken = new Set<string>();
  const moves: Move[] = [];
  for (const a of there) {
    const home = homes.get(a.id);
    const score = (s: Seat & { floor: number }) => (s.areaId === a.areaId ? 0 : home && s.floor === home.floor ? 1 : 2 + Math.abs(s.floor - (home?.floor ?? 0)));
    const pick = free.filter((s) => !taken.has(seatKey(s))).sort((x, y) => score(x) - score(y))[0];
    if (!pick) continue;
    taken.add(seatKey(pick));
    moves.push({ id: a.id, name: a.name, from: { areaId: a.areaId, slot: a.slot }, to: { areaId: pick.areaId, slot: pick.slot } });
  }
  return { there, moves, fits: moves.length === there.length, free: free.length };
}

/* ---------- validation of what comes back from storage ---------- */

const HEX = /^#[0-9a-f]{6}$/i;
const TONES: Tone[] = ["cercano", "profesional", "divertido", "calmado"];
const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.slice(0, max) : fallback);

const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback);
const color = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v) ? v : fallback);
const clamp = (n: unknown, lo: number, hi: number, fallback: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback);

/** Reads a look from storage. Also understands the first version, which had a single `accessory`. */
export function parseLook(look: Record<string, unknown>): Look {
  const old = look.accessory;
  return {
    skin: color(look.skin, SKINS[0]),
    hair: color(look.hair, HAIRS[0]),
    hairStyle: oneOf(look.hairStyle, Object.keys(HAIR_STYLES) as HairStyle[], "corto"),
    shirt: color(look.shirt, SHIRTS[0]),
    shirtStyle: oneOf(look.shirtStyle, Object.keys(SHIRT_STYLES) as ShirtStyle[], "camiseta"),
    pants: color(look.pants, PANTS[0]),
    hat: oneOf(look.hat, Object.keys(HATS) as Hat[], old === "cap" ? "gorra" : "none"),
    eyes: oneOf(look.eyes, Object.keys(EYES) as Eyes[], old === "glasses" ? "gafas" : "none"),
    headset: typeof look.headset === "boolean" ? look.headset : old === "headset",
    scarf: look.scarf === true,
    logo: look.logo !== false,
  };
}

const ID = /^[a-z0-9_-]{1,32}$/i;
export const newAreaId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

function parseConfig(raw: unknown): OfficeConfig {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const env = oneOf<Env>(o.env, ENV_IDS, "coworking");
  let floors: FloorCfg[] = [];
  if (Array.isArray(o.floors)) {
    const seen = new Set<string>();
    floors = o.floors.slice(0, MAX_FLOORS).map((f, i) => {
      const fo = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
      const areas: Area[] = (Array.isArray(fo.areas) ? fo.areas : []).slice(0, MAX_AREAS).flatMap((x, j) => {
        const ao = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
        let id = typeof ao.id === "string" && ID.test(ao.id) ? ao.id : newAreaId();
        if (seen.has(id)) id = newAreaId();
        seen.add(id);
        return [{ id, name: str(ao.name, 40).trim() || `Área ${j + 1}`, desks: clamp(ao.desks, 1, MAX_DESKS, 6) }];
      });
      const zones = ZONE_IDS.filter((z) => Array.isArray(fo.zones) && fo.zones.includes(z));
      const appId = typeof fo.appId === "string" && /^[\w-]{1,64}$/.test(fo.appId) ? fo.appId : undefined;
      const fenv = typeof fo.env === "string" && (ENV_IDS as readonly string[]).includes(fo.env) ? (fo.env as Env) : undefined;
      return { name: str(fo.name, 40).trim() || `Piso ${i + 1}`, areas: areas.length ? areas : [{ id: newAreaId(), name: "Oficina", desks: 6 }], ...(zones.length ? { zones } : {}), ...(appId ? { appId } : {}), ...(fenv ? { env: fenv } : {}) };
    });
  } else if (typeof o.floors === "number") {
    floors = Array.from({ length: clamp(o.floors, 1, 3, 1) }, (_, i) => ({ name: `Piso ${i + 1}`, areas: [{ id: `m${i}`, name: "Oficina", desks: 6 }] }));
  }
  // The common areas are the company's, not each office's. Older saves kept them per floor: gather them all.
  const legacy = ZONE_IDS.filter((z) => floors.some((f) => f.zones?.includes(z)));
  const commons = Array.isArray(o.commons) ? ZONE_IDS.filter((z) => (o.commons as unknown[]).includes(z)) : legacy.length ? legacy : DEFAULT_COMMONS;
  return { env, commons, floors: (floors.length ? floors : DEFAULT_CONFIG.floors).map((f) => ({ ...f, zones: undefined })) };
}

/** Reads the list. Understands the first version (a `desk` number); anyone without a valid seat gets the first free one. */
function parseList(raw: unknown, cfgIn: OfficeConfig): { list: Assistant[]; cfg: OfficeConfig } {
  let cfg = cfgIn;
  if (!Array.isArray(raw)) return { list: [], cfg };
  const placed: (Assistant | null)[] = [];
  const loose: Assistant[] = [];
  const used = new Set<string>();
  for (const r of raw.slice(0, 400)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const look = (o.look ?? {}) as Record<string, unknown>;
    const id = str(o.id, 64);
    const name = str(o.name, 40).trim();
    if (!id || !name) continue;
    let seat: Seat | null = null;
    if (typeof o.areaId === "string" && typeof o.slot === "number") seat = { areaId: o.areaId, slot: o.slot };
    else if (typeof o.desk === "number" && Number.isInteger(o.desk) && o.desk >= 0) {
      const area = cfg.floors[Math.floor(o.desk / 6)]?.areas[0];
      if (area) seat = { areaId: area.id, slot: o.desk % 6 };
    }
    const a: Assistant = {
      id,
      name,
      role: str(o.role, 40),
      task: str(o.task, 280),
      instructions: str(o.instructions, 1000),
      channel: o.channel === "web" || o.channel === "whatsapp" || o.channel === "interno" ? o.channel : "web",
      tone: TONES.includes(o.tone as Tone) ? (o.tone as Tone) : "cercano",
      voiceId: str(o.voiceId, 120),
      look: parseLook(look),
      active: o.active !== false,
      rest: o.rest === "agua" ? "agua" : isZone(o.rest) ? o.rest : "cafe",
      areaId: seat?.areaId ?? "",
      slot: seat?.slot ?? 0,
      createdAt: typeof o.createdAt === "number" ? o.createdAt : 0,
    };
    if (seat && seatOk(cfg, seat) && !used.has(seatKey(seat))) {
      used.add(seatKey(seat));
      placed.push(a);
    } else loose.push(a);
  }
  const out = placed.filter((a): a is Assistant => !!a);
  for (const a of loose) {
    let s = freeSeats(cfg, out)[0];
    if (!s) {
      // No desk left (the saved setup shrank): give the last area one more desk rather than lose someone.
      const last = cfg.floors[cfg.floors.length - 1];
      const area = last.areas[last.areas.length - 1];
      if (area.desks >= MAX_DESKS) continue;
      cfg = { ...cfg, floors: cfg.floors.map((f) => (f === last ? { ...f, areas: f.areas.map((x) => (x === area ? { ...x, desks: x.desks + 1 } : x)) } : f)) };
      s = freeSeats(cfg, out)[0];
      if (!s) continue;
    }
    out.push({ ...a, areaId: s.areaId, slot: s.slot });
  }
  const order = new Map(allSeats(cfg).map((s, i) => [seatKey(s), i]));
  return { list: out.sort((x, y) => (order.get(seatKey(x)) ?? 0) - (order.get(seatKey(y)) ?? 0)), cfg };
}

/* ---------- store (one list and one setup per company) ---------- */

const LIST = "cb.office.v1.";
const CFG = "cb.office.cfg.v2.";
const CFG_V1 = "cb.office.cfg.v1.";
const EMPTY: Assistant[] = [];
type Loaded = { list: Assistant[]; cfg: OfficeConfig };
const loaded = new Map<string, Loaded>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load(companyId: string): Loaded {
  const hit = loaded.get(companyId);
  if (hit) return hit;
  let cfg: OfficeConfig = DEFAULT_CONFIG;
  let rawList: unknown = [];
  try {
    const raw = localStorage.getItem(CFG + companyId) ?? localStorage.getItem(CFG_V1 + companyId);
    if (raw) cfg = parseConfig(JSON.parse(raw));
    const l = localStorage.getItem(LIST + companyId);
    if (l) rawList = JSON.parse(l);
  } catch {}
  const res = parseList(rawList, cfg);
  const out = { list: res.list.length ? res.list : EMPTY, cfg: res.cfg };
  loaded.set(companyId, out);
  return out;
}
const read = (companyId: string) => load(companyId).list;
const readCfg = (companyId: string) => load(companyId).cfg;

/** Saves the list and/or the setup in one go, so the screens never see one without the other. */
function commit(companyId: string, next: { list?: Assistant[]; cfg?: OfficeConfig }) {
  const cur = load(companyId);
  const out = { list: next.list ?? cur.list, cfg: next.cfg ?? cur.cfg };
  loaded.set(companyId, out);
  try {
    if (next.list) localStorage.setItem(LIST + companyId, JSON.stringify(out.list));
    if (next.cfg) localStorage.setItem(CFG + companyId, JSON.stringify(out.cfg));
  } catch {}
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  // Another tab changed something: forget what we kept and read it again.
  const onStorage = (e: StorageEvent) => {
    if (!e.key) return;
    const id = e.key.startsWith(CFG) ? e.key.slice(CFG.length) : e.key.startsWith(LIST) ? e.key.slice(LIST.length) : null;
    if (id === null) return;
    loaded.delete(id);
    cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

export type HireDraft = Pick<Assistant, "name" | "role" | "task" | "instructions" | "channel" | "tone"> & { look?: Look; seat?: Seat; /** "gender:f" / "gender:m": the voice of the office character */ voiceId?: string };
export type OpResult = { ok: boolean; moves: Move[]; reason?: string };

const log = (companyId: string, actor: string, text: string, coalesce?: number) => logEvent(companyId, { assistantId: null, assistantName: "", kind: "office", text, actor }, coalesce);
const movedText = (cfg: OfficeConfig, moves: Move[]) => (moves.length ? `; pasó a ${moves.map((m) => `${m.name} (${seatLabel(cfg, m.to)})`).join(", ")}` : "");
const withMoves = (list: Assistant[], moves: Move[]) => {
  const to = new Map(moves.map((m) => [m.id, m.to]));
  return list.map((a) => (to.has(a.id) ? { ...a, ...(to.get(a.id) as Seat) } : a));
};
const sortList = (cfg: OfficeConfig, list: Assistant[]) => {
  const order = new Map(allSeats(cfg).map((s, i) => [seatKey(s), i]));
  return [...list].sort((x, y) => (order.get(seatKey(x)) ?? 0) - (order.get(seatKey(y)) ?? 0));
};
const mapArea = (cfg: OfficeConfig, areaId: string, fn: (a: Area) => Area): OfficeConfig => ({ ...cfg, floors: cfg.floors.map((f) => ({ ...f, areas: f.areas.map((a) => (a.id === areaId ? fn(a) : a)) })) });

export function useOffice(companyId: string, actor: string) {
  const list = useSyncExternalStore(
    subscribe,
    () => read(companyId),
    () => EMPTY,
  );
  const config = useSyncExternalStore(
    subscribe,
    () => readCfg(companyId),
    () => DEFAULT_CONFIG,
  );

  /** Seats an assistant at the desk the person chose, or at the first free one. Returns it, or null when there is no desk. */
  const hire = useCallback(
    (d: HireDraft): Assistant | null => {
      const { list: cur, cfg } = load(companyId);
      const wanted = d.seat && seatOk(cfg, d.seat) && !cur.some((a) => seatKey(a) === seatKey(d.seat as Seat)) ? d.seat : null;
      const seat = wanted ?? freeSeats(cfg, cur)[0];
      if (!seat) return null;
      const name = d.name.trim().slice(0, 40);
      const a: Assistant = {
        id: newId(),
        name,
        role: d.role.trim().slice(0, 40),
        task: d.task.trim().slice(0, 280),
        instructions: d.instructions.trim().slice(0, 1000),
        channel: d.channel,
        tone: d.tone,
        voiceId: d.voiceId ?? "",
        look: d.look ?? lookFor(name),
        active: true,
        rest: cur.length % 2 === 0 ? "cafe" : "agua",
        areaId: seat.areaId,
        slot: seat.slot,
        createdAt: Date.now(),
      };
      commit(companyId, { list: sortList(cfg, [...cur, a]) });
      logEvent(companyId, { assistantId: a.id, assistantName: a.name, kind: "hire", text: `Contrató a ${a.name}${a.role ? ` (${a.role})` : ""} · ${seatLabel(cfg, seat)}`, actor });
      return a;
    },
    [companyId, actor],
  );

  const update = useCallback(
    (id: string, patch: Partial<Omit<Assistant, "id" | "areaId" | "slot" | "createdAt">>) => {
      const cur = read(companyId);
      const before = cur.find((a) => a.id === id);
      if (!before) return;
      commit(companyId, { list: cur.map((a) => (a.id === id ? { ...a, ...patch, look: patch.look ? { ...a.look, ...patch.look } : a.look } : a)) });
      // One trace line per field that really changed; typing in a field keeps updating the same line.
      const after = { ...before, ...patch };
      const note = (key: string, text: string) => logEvent(companyId, { assistantId: id, assistantName: after.name, kind: "edit", text, actor, key: `edit:${key}` }, 45_000);
      if (patch.name !== undefined && patch.name !== before.name) note("name", `Cambió su nombre a «${patch.name}»`);
      if (patch.role !== undefined && patch.role !== before.role) note("role", `Cambió su puesto a «${patch.role || "sin puesto"}»`);
      if (patch.task !== undefined && patch.task !== before.task) note("task", "Editó «Qué hace»");
      if (patch.instructions !== undefined && patch.instructions !== before.instructions) note("instructions", "Editó sus instrucciones");
      if (patch.channel && patch.channel !== before.channel) note("channel", `Cambió su canal de ${CHANNELS[before.channel].label} a ${CHANNELS[patch.channel].label}`);
      if (patch.tone && patch.tone !== before.tone) note("tone", `Cambió su forma de hablar a ${TONE_LABELS[patch.tone].label}`);
      if (patch.voiceId !== undefined && patch.voiceId !== before.voiceId) note("voice", "Cambió su voz");
      if (patch.active !== undefined && patch.active !== before.active) note("active", patch.active ? "Lo activó: vuelve a su puesto" : "Lo pausó: se fue a descansar");
      if (patch.rest && patch.rest !== before.rest) note("rest", "Cambió dónde descansa");
      if (patch.look) note("look", "Cambió su apariencia");
    },
    [companyId, actor],
  );

  /** Moves an assistant to another desk. If someone sits there, they swap places. */
  const moveTo = useCallback(
    (id: string, seat: Seat): { ok: boolean; swapped?: string } => {
      const { list: cur, cfg } = load(companyId);
      const me = cur.find((a) => a.id === id);
      if (!me || !seatOk(cfg, seat) || seatKey(me) === seatKey(seat)) return { ok: false };
      const other = cur.find((a) => seatKey(a) === seatKey(seat));
      const mine: Seat = { areaId: me.areaId, slot: me.slot };
      const next = cur.map((a) => (a.id === id ? { ...a, ...seat } : other && a.id === other.id ? { ...a, ...mine } : a));
      commit(companyId, { list: sortList(cfg, next) });
      logEvent(companyId, { assistantId: id, assistantName: me.name, kind: "edit", text: `Cambió de lugar: ${seatLabel(cfg, seat)}${other ? ` (intercambió con ${other.name})` : ""}`, actor });
      return { ok: true, swapped: other?.name };
    },
    [companyId, actor],
  );

  const remove = useCallback(
    (id: string) => {
      const cur = read(companyId);
      const gone = cur.find((a) => a.id === id);
      commit(companyId, { list: cur.filter((a) => a.id !== id) });
      if (gone) logEvent(companyId, { assistantId: id, assistantName: gone.name, kind: "remove", text: `Quitó a ${gone.name} de la oficina`, actor });
    },
    [companyId, actor],
  );

  /** Gives an assistant an order. It is only recorded for now: nothing runs it until the backend can. */
  const order = useCallback(
    (id: string, text: string) => {
      const a = read(companyId).find((x) => x.id === id);
      const t = text.trim().slice(0, 500);
      if (!a || !t) return;
      logEvent(companyId, { assistantId: id, assistantName: a.name, kind: "order", text: t, actor, status: "registrada" });
    },
    [companyId, actor],
  );

  const setEnv = useCallback(
    (env: Env) => {
      const cfg = readCfg(companyId);
      if (cfg.env === env) return;
      commit(companyId, { cfg: { ...cfg, env } });
      log(companyId, actor, `Cambió el ambiente a ${ENVS[env].label}`, 0);
    },
    [companyId, actor],
  );

  const setFloorEnv = useCallback(
    (index: number, env: Env) => {
      const cfg = readCfg(companyId);
      const f = cfg.floors[index];
      if (!f || envOf(cfg, index) === env) return;
      commit(companyId, { cfg: { ...cfg, floors: cfg.floors.map((x, i) => (i === index ? { ...x, env } : x)) } });
      log(companyId, actor, `${f.name}: cambió el ambiente a ${ENVS[env].label}`, 0);
    },
    [companyId, actor],
  );

  /** One floor per app: a new app gets its own floor (one desk, empty), a renamed app renames its floor, an app that is gone loses its floor if nobody works there. */
  const syncApps = useCallback(
    (apps: { id: string; name: string }[]) => {
      const { list: cur, cfg } = load(companyId);
      if (!apps.length) return;
      const byApp = new Map(apps.map((a) => [a.id, a]));
      const busy = (f: FloorCfg) => cur.some((x) => f.areas.some((a) => a.id === x.areaId));
      let floors = cfg.floors.filter((f) => (f.appId ? byApp.has(f.appId) || busy(f) : true));
      // the starter floor goes away once the first app floor exists and nobody sits in it
      const hasAppFloor = apps.some((a) => floors.some((f) => f.appId === a.id)) || apps.length > 0;
      if (hasAppFloor) floors = floors.filter((f) => f.appId || busy(f) || !(/^Piso \d+$/.test(f.name) && f.areas.length === 1 && f.areas[0].desks === 6));
      floors = floors.map((f) => (f.appId && byApp.get(f.appId) && byApp.get(f.appId)!.name.slice(0, 40) !== f.name ? { ...f, name: byApp.get(f.appId)!.name.slice(0, 40) } : f));
      const made: string[] = [];
      for (const a of apps) {
        if (floors.length >= MAX_FLOORS) break;
        if (!floors.some((f) => f.appId === a.id)) {
          floors = [...floors, { name: a.name.slice(0, 40), appId: a.id, areas: [{ id: newAreaId(), name: "Oficina", desks: 1 }] }];
          made.push(a.name);
        }
      }
      if (!floors.length) floors = DEFAULT_CONFIG.floors;
      if (JSON.stringify(floors) === JSON.stringify(cfg.floors)) return;
      commit(companyId, { cfg: { ...cfg, floors } });
      if (made.length) log(companyId, actor, `Creó ${made.length === 1 ? "el piso" : "los pisos"} ${made.map((m) => `«${m}»`).join(", ")} para ${made.length === 1 ? "tu app" : "tus apps"}`);
    },
    [companyId, actor],
  );

  /* floors and areas. Anything that would empty desks first moves the people to free desks and says so in the history. */

  const addFloor = useCallback((): number => {
    const cfg = readCfg(companyId);
    if (cfg.floors.length >= MAX_FLOORS) return -1;
    const n = cfg.floors.length + 1;
    commit(companyId, { cfg: { ...cfg, floors: [...cfg.floors, { name: `Piso ${n}`, areas: [{ id: newAreaId(), name: "Oficina", desks: 6 }] }] } });
    log(companyId, actor, `Agregó el piso ${n}`);
    return n - 1;
  }, [companyId, actor]);

  const renameFloor = useCallback(
    (index: number, name: string) => {
      const cfg = readCfg(companyId);
      const nm = name.trim().slice(0, 40);
      if (!cfg.floors[index] || !nm || cfg.floors[index].name === nm) return;
      commit(companyId, { cfg: { ...cfg, floors: cfg.floors.map((f, i) => (i === index ? { ...f, name: nm } : f)) } });
      log(companyId, actor, `Renombró «${cfg.floors[index].name}» como «${nm}»`, 30_000);
    },
    [companyId, actor],
  );

  const setCommons = useCallback(
    (zones: ZoneId[]) => {
      const cfg = readCfg(companyId);
      const next = ZONE_IDS.filter((z) => zones.includes(z));
      const before = cfg.commons;
      if (next.join() === before.join()) return;
      commit(companyId, { cfg: { ...cfg, commons: next } });
      const added = next.filter((z) => !before.includes(z)).map((z) => ZONES[z].label);
      const gone = before.filter((z) => !next.includes(z)).map((z) => ZONES[z].label);
      log(companyId, actor, `Zonas comunes: ${[added.length ? `agregó ${added.join(", ")}` : "", gone.length ? `quitó ${gone.join(", ")}` : ""].filter(Boolean).join("; ")}`);
    },
    [companyId, actor],
  );


  const addArea = useCallback(
    (floor: number, name: string, desks: number): string | null => {
      const cfg = readCfg(companyId);
      const f = cfg.floors[floor];
      if (!f || f.areas.length >= MAX_AREAS) return null;
      const id = newAreaId();
      const nm = name.trim().slice(0, 40) || `Área ${f.areas.length + 1}`;
      commit(companyId, { cfg: { ...cfg, floors: cfg.floors.map((x, i) => (i === floor ? { ...x, areas: [...x.areas, { id, name: nm, desks: clamp(desks, 1, MAX_DESKS, 6) }] } : x)) } });
      log(companyId, actor, `Creó el área «${nm}» en ${f.name}`);
      return id;
    },
    [companyId, actor],
  );

  const updateArea = useCallback(
    (areaId: string, patch: { name?: string; desks?: number }): OpResult => {
      const { list: cur, cfg } = load(companyId);
      const info = areaInfo(cfg, areaId);
      if (!info) return { ok: false, moves: [], reason: "Esa área ya no existe." };
      const desks = patch.desks === undefined ? info.area.desks : clamp(patch.desks, 1, MAX_DESKS, info.area.desks);
      const name = patch.name === undefined ? info.area.name : patch.name.trim().slice(0, 40) || info.area.name;
      let moves: Move[] = [];
      if (desks < info.area.desks) {
        const plan = planVacate(cfg, cur, { kind: "resize", areaId, desks });
        if (!plan.fits) return { ok: false, moves: [], reason: `No hay puestos libres para ${plan.there.length - plan.moves.length === 1 ? "una persona" : "todas las personas"} de los puestos que quitas.` };
        moves = plan.moves;
      }
      const next = mapArea(cfg, areaId, (a) => ({ ...a, name, desks }));
      commit(companyId, { cfg: next, list: moves.length ? sortList(next, withMoves(cur, moves)) : cur });
      if (name !== info.area.name) log(companyId, actor, `Renombró el área «${info.area.name}» como «${name}»`, 30_000);
      if (desks !== info.area.desks) log(companyId, actor, `«${name}» ahora tiene ${desks} ${desks === 1 ? "puesto" : "puestos"}${movedText(next, moves)}`, 8_000);
      return { ok: true, moves };
    },
    [companyId, actor],
  );

  const removeArea = useCallback(
    (areaId: string): OpResult => {
      const { list: cur, cfg } = load(companyId);
      const info = areaInfo(cfg, areaId);
      if (!info) return { ok: false, moves: [] };
      if (cfg.floors[info.floor].areas.length <= 1) return { ok: false, moves: [], reason: "Cada piso necesita al menos un área." };
      const plan = planVacate(cfg, cur, { kind: "area", areaId });
      if (!plan.fits) return { ok: false, moves: [], reason: "No hay puestos libres en otras áreas para todas las personas de esta." };
      const next: OfficeConfig = { ...cfg, floors: cfg.floors.map((f) => ({ ...f, areas: f.areas.filter((a) => a.id !== areaId) })) };
      commit(companyId, { cfg: next, list: sortList(next, withMoves(cur, plan.moves)) });
      log(companyId, actor, `Quitó el área «${info.area.name}»${movedText(next, plan.moves)}`);
      return { ok: true, moves: plan.moves };
    },
    [companyId, actor],
  );

  const removeFloor = useCallback(
    (index: number): OpResult => {
      const { list: cur, cfg } = load(companyId);
      if (cfg.floors.length <= 1 || !cfg.floors[index]) return { ok: false, moves: [], reason: "La oficina necesita al menos un piso." };
      const plan = planVacate(cfg, cur, { kind: "floor", index });
      if (!plan.fits) return { ok: false, moves: [], reason: `Abajo solo ${plan.free === 1 ? "queda 1 puesto libre" : `quedan ${plan.free} puestos libres`}.` };
      const next: OfficeConfig = { ...cfg, floors: cfg.floors.filter((_, i) => i !== index) };
      commit(companyId, { cfg: next, list: sortList(next, withMoves(cur, plan.moves)) });
      log(companyId, actor, `Quitó «${cfg.floors[index].name}»${movedText(next, plan.moves)}`);
      return { ok: true, moves: plan.moves };
    },
    [companyId, actor],
  );

  const capacity = totalDesks(config);
  return useMemo(
    () => ({ list, config, capacity, full: list.length >= capacity, hire, update, moveTo, remove, order, setEnv, setFloorEnv, syncApps, addFloor, renameFloor, setCommons, addArea, updateArea, removeArea, removeFloor }),
    [list, config, capacity, hire, update, moveTo, remove, order, setEnv, setFloorEnv, syncApps, addFloor, renameFloor, setCommons, addArea, updateArea, removeArea, removeFloor],
  );
}
