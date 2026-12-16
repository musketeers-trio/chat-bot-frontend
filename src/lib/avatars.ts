"use client";

import { companyStore, oneOf, str, uid, type Outcome } from "./company-store";
import { COSTUMES, type Costume } from "./costumes";
import { detachAvatar } from "./dots";

/**
 * Avatar prototypes of a company: ready-made ones from the catalog (the Orb costumes) and its own,
 * uploaded as an image. Each prototype can show emotions: the company chooses which ones, the
 * words that trigger them and, for an uploaded avatar, one image per emotion.
 *
 * PROTOTYPE: stored in this browser. Uploaded images are shrunk to 256 px first so they fit;
 * the backend will keep the originals (see docs/backend-pending.md, "Avatares").
 */

export const EMOTION_IDS = ["neutral", "feliz", "sorprendido", "pensativo", "triste", "molesto"] as const;
export type EmotionId = (typeof EMOTION_IDS)[number];
export type OrbMood = "neutral" | "happy" | "ouch";

export const EMOTIONS: Record<EmotionId, { label: string; hint: string; mood: OrbMood; triggers: string }> = {
  neutral: { label: "Neutral", hint: "Cuando nada más aplica", mood: "neutral", triggers: "" },
  feliz: { label: "Feliz", hint: "Agradecimientos y buenas noticias", mood: "happy", triggers: "gracias, genial, perfecto, excelente, jaja, buenísimo" },
  sorprendido: { label: "Sorprendido", hint: "Algo inesperado", mood: "neutral", triggers: "wow, increíble, en serio, no puede ser, sorpresa" },
  pensativo: { label: "Pensativo", hint: "Dudas y preguntas abiertas", mood: "neutral", triggers: "tal vez, quizás, no sé, duda, cómo funciona" },
  triste: { label: "Triste", hint: "Problemas y malas noticias", mood: "ouch", triggers: "lamento, problema, no funciona, error, falla, mal" },
  molesto: { label: "Molesto", hint: "Quejas y urgencias", mood: "ouch", triggers: "molesto, queja, reclamo, urgente, pésimo, harto" },
};

/** Animation frames for talking: the same picture with the mouth or eyes in another position. */
export const FRAME_IDS = ["closed", "open", "round", "blink"] as const;
export type FrameId = (typeof FRAME_IDS)[number];
export const FRAMES: Record<FrameId, { label: string; hint: string }> = {
  closed: { label: "Boca cerrada", hint: "Entre sílabas y en las pausas al hablar" },
  open: { label: "Boca abierta", hint: "Vocales abiertas: a, e" },
  round: { label: "Boca en O", hint: "Vocales redondas: o, u" },
  blink: { label: "Ojos cerrados", hint: "Parpadeo cada pocos segundos" },
};
export type Anim = Partial<Record<FrameId, string>>;

export type EmotionCfg = { enabled: boolean; triggers: string; image?: string };
export type Avatar = {
  id: string;
  name: string;
  source: "catalogo" | "subido";
  /** Catalog prototypes: which Orb costume */
  costume?: Costume;
  /** Uploaded prototypes: the base image (a PNG data URL) */
  image?: string;
  /** Uploaded prototypes: the expression the picture already has (a laughing dog is "feliz") */
  baseMood: EmotionId;
  /** Uploaded prototypes: dress the base image for each emotion by itself (color, motion, small details) */
  auto: boolean;
  emotions: Record<EmotionId, EmotionCfg>;
  /** Uploaded prototypes: frames that make the mouth and eyes move (drawn by the AI from the base image) */
  anim?: Anim;
  createdAt: number;
};

export const MAX_AVATARS = 12;
const MAX_IMAGE = 220_000; // characters of the data URL after shrinking
const DATA_URL = /^data:image\/png;base64,[a-z0-9+/=]+$/i; // PNG only: it keeps the transparent background
const okImage = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_IMAGE && DATA_URL.test(v);

export const defaultEmotions = (): Record<EmotionId, EmotionCfg> =>
  Object.fromEntries(EMOTION_IDS.map((e) => [e, { enabled: true, triggers: EMOTIONS[e].triggers }])) as Record<EmotionId, EmotionCfg>;

/** Keeps only valid PNG frames under known names. */
function cleanAnim(v: unknown): Anim {
  const out: Anim = {};
  if (!v || typeof v !== "object") return out;
  for (const f of FRAME_IDS) {
    const img = (v as Record<string, unknown>)[f];
    if (okImage(img)) out[f] = img;
  }
  return out;
}

type Store = { avatars: Avatar[] };
const EMPTY: Store = { avatars: [] };

function parse(raw: unknown): Store {
  const o = (raw && typeof raw === "object" ? raw : {}) as { avatars?: unknown };
  const avatars: Avatar[] = [];
  for (const r of Array.isArray(o.avatars) ? o.avatars.slice(0, MAX_AVATARS) : []) {
    if (!r || typeof r !== "object") continue;
    const a = r as Record<string, unknown>;
    const id = str(a.id, 40);
    const name = str(a.name, 40).trim();
    if (!id || !name) continue;
    const source = oneOf<Avatar["source"]>(a.source, ["catalogo", "subido"], "catalogo");
    const em = (a.emotions && typeof a.emotions === "object" ? a.emotions : {}) as Record<string, Record<string, unknown> | undefined>;
    const emotions = defaultEmotions();
    for (const e of EMOTION_IDS) {
      const c = em[e];
      if (!c || typeof c !== "object") continue;
      emotions[e] = { enabled: e === "neutral" ? true : c.enabled !== false, triggers: str(c.triggers, 300), ...(okImage(c.image) ? { image: c.image } : {}) };
    }
    const costume = COSTUMES.find((c) => c.id === a.costume)?.id;
    if (source === "subido" && !okImage(a.image)) continue;
    const anim = source === "subido" ? cleanAnim(a.anim) : {};
    avatars.push({ id, name, source, auto: a.auto !== false, baseMood: oneOf<EmotionId>(a.baseMood, EMOTION_IDS, "neutral"), ...(source === "catalogo" ? { costume: costume ?? "liquido" } : { image: a.image as string }), emotions, ...(Object.keys(anim).length ? { anim } : {}), createdAt: typeof a.createdAt === "number" ? a.createdAt : 0 });
  }
  return { avatars };
}

const store = companyStore("avatars", 1, parse, EMPTY);

export const useAvatars = (companyId: string) => store.useStore(companyId).avatars;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

export function addFromCatalog(companyId: string, costume: Costume): Outcome<Avatar> {
  const list = store.read(companyId).avatars;
  if (list.length >= MAX_AVATARS) return { ok: false, message: `Llegaste al máximo de ${MAX_AVATARS} avatares.` };
  const label = COSTUMES.find((c) => c.id === costume)?.label ?? "Avatar";
  const same = list.filter((a) => a.costume === costume).length;
  const a: Avatar = { id: uid("av").slice(3), name: same ? `${label} ${same + 1}` : label, source: "catalogo", costume, auto: true, baseMood: "neutral", emotions: defaultEmotions(), createdAt: Date.now() };
  store.write(companyId, { avatars: [a, ...list] });
  return { ok: true, data: a };
}

export function addUploaded(companyId: string, name: string, image: string, baseMood: EmotionId = "neutral"): Outcome<Avatar> {
  const list = store.read(companyId).avatars;
  if (list.length >= MAX_AVATARS) return { ok: false, message: `Llegaste al máximo de ${MAX_AVATARS} avatares.` };
  if (!okImage(image)) return { ok: false, message: "La imagen no es válida o es demasiado pesada." };
  const n = clean(name);
  if (n.length < 2) return { ok: false, message: "Ponle un nombre al avatar." };
  const a: Avatar = { id: uid("av").slice(3), name: n, source: "subido", image, auto: true, baseMood, emotions: defaultEmotions(), createdAt: Date.now() };
  return store.write(companyId, { avatars: [a, ...list] }) ? { ok: true, data: a } : { ok: false, message: "No cabe en el navegador. Borra un avatar o usa una imagen más liviana." };
}

export const renameAvatar = (companyId: string, id: string, name: string) => {
  const n = clean(name);
  if (n.length >= 2) store.update(companyId, (s) => ({ avatars: s.avatars.map((a) => (a.id === id ? { ...a, name: n.slice(0, 40) } : a)) }));
};

export function setEmotion(companyId: string, id: string, e: EmotionId, patch: Partial<EmotionCfg> & { clearImage?: boolean }): boolean {
  const { clearImage, ...rest } = patch;
  if (rest.image !== undefined && !okImage(rest.image)) return false;
  return store.update(companyId, (s) => ({
    avatars: s.avatars.map((a) => {
      if (a.id !== id) return a;
      const cur = a.emotions[e];
      const next: EmotionCfg = { ...cur, ...rest, enabled: e === "neutral" ? true : (rest.enabled ?? cur.enabled) };
      if (clearImage) delete next.image;
      return { ...a, emotions: { ...a.emotions, [e]: next } };
    }),
  }));
}

/** Saves a whole edit at once (the editor's "Guardar cambios"): the name and every emotion. */
export function saveAvatar(companyId: string, id: string, v: { name: string; auto: boolean; baseMood: EmotionId; image?: string; anim?: Anim; emotions: Record<EmotionId, EmotionCfg> }): Outcome {
  const name = clean(v.name).slice(0, 40);
  if (name.length < 2) return { ok: false, message: "Ponle un nombre al avatar." };
  const emotions = defaultEmotions();
  for (const e of EMOTION_IDS) {
    const c = v.emotions[e];
    if (c.image !== undefined && !okImage(c.image)) return { ok: false, message: `La imagen de "${EMOTIONS[e].label}" no es válida.` };
    emotions[e] = { enabled: e === "neutral" ? true : c.enabled, triggers: c.triggers.slice(0, 300), ...(c.image ? { image: c.image } : {}) };
  }
  if (v.image !== undefined && !okImage(v.image)) return { ok: false, message: "La imagen del avatar no es válida." };
  for (const f of FRAME_IDS) if (v.anim?.[f] !== undefined && !okImage(v.anim[f])) return { ok: false, message: `El cuadro "${FRAMES[f].label}" no es válido.` };
  const anim = cleanAnim(v.anim);
  // the base image can be replaced (a wrong upload); only uploaded avatars have one
  const ok = store.update(companyId, (s) => ({ avatars: s.avatars.map((a) => (a.id === id ? { ...a, name, auto: v.auto, baseMood: v.baseMood, emotions, ...(a.source === "subido" && v.image ? { image: v.image } : {}), ...(a.source === "subido" && v.anim ? { anim } : {}) } : a)) }));
  return ok ? { ok: true, data: undefined } : { ok: false, message: "No cabe en el navegador. Quita alguna imagen o borra un avatar." };
}

export function removeAvatar(companyId: string, id: string) {
  store.update(companyId, (s) => ({ avatars: s.avatars.filter((a) => a.id !== id) }));
  detachAvatar(companyId, id);
}

/* ---------- emotions ---------- */

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Which emotion a message calls for: the enabled one whose words appear most; neutral when none does. */
export function detectEmotion(a: Pick<Avatar, "emotions"> & Partial<Pick<Avatar, "source" | "image" | "auto" | "baseMood">>, text: string): EmotionId {
  const t = plain(text);
  let best: EmotionId = "neutral";
  let score = 0;
  for (const e of EMOTION_IDS) {
    const c = a.emotions[e];
    if (e === "neutral" || !c.enabled) continue;
    if (!emotionReady(a, e)) continue;
    const hits = c.triggers
      .split(",")
      .map((w) => plain(w).trim())
      .filter(Boolean)
      .reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
    if (hits > score) {
      best = e;
      score = hits;
    }
  }
  return best;
}

/**
 * Can this emotion be shown with a face that fits it? For a catalog avatar, always (the Orb has
 * its own faces). For an uploaded one, only if the company gave an image for it, or the picture
 * already has that expression, or the picture is neutral and the system dresses it for the emotion.
 * A laughing picture is never shown as "triste": that emotion waits for its own image.
 */
export function emotionReady(a: Partial<Pick<Avatar, "source" | "image" | "auto" | "baseMood" | "emotions">>, e: EmotionId): boolean {
  if (a.source !== "subido") return true;
  if (e === "neutral") return true;
  if (a.emotions?.[e]?.image) return true;
  const base = a.baseMood ?? "neutral";
  return e === base || (base === "neutral" && a.auto !== false);
}

/**
 * What to show for an uploaded avatar in an emotion: its own image if the company gave one, else the
 * base image (dressed for the emotion only when the picture is neutral and `auto` is on). When the
 * emotion has no fitting face yet, the neutral one. Null for catalog avatars: they use the Orb's mood.
 */
export function faceFor(a: Avatar, e: EmotionId): { src: string; fx: boolean } | null {
  if (a.source !== "subido" || !a.image) return null;
  const own = a.emotions[e]?.enabled ? a.emotions[e].image : undefined;
  if (own) return { src: own, fx: false };
  if (e === "neutral" || e === a.baseMood || !emotionReady(a, e)) return { src: a.emotions.neutral?.image ?? a.image, fx: false };
  return { src: a.image, fx: a.auto && !!a.emotions[e]?.enabled };
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Shrinks a bitmap until its PNG fits the storage limit. Null when even the smallest is too heavy. */
function fitBitmap(bmp: ImageBitmap): string | null {
  for (const max of [256, 192, 128]) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, w, h);
    const url = c.toDataURL("image/png");
    if (okImage(url)) return url;
  }
  return null;
}

/**
 * Shrinks a picked PNG to fit. Only real PNG files are accepted: the type is checked by the file's
 * first bytes, not by its name or the type the browser reports. The result is a PNG too, so a
 * transparent background stays transparent. If it is still too heavy it is shrunk further.
 */
export async function imageFromFile(file: File): Promise<Outcome<string>> {
  if (file.size > 8_000_000) return { ok: false, message: "La imagen pesa más de 8 MB." };
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (!PNG_SIGNATURE.every((b, i) => head[i] === b)) return { ok: false, message: "Sube una imagen PNG. Si tiene fondo transparente, se ve mucho mejor." };
  try {
    const bmp = await createImageBitmap(file);
    const url = fitBitmap(bmp);
    bmp.close();
    return url ? { ok: true, data: url } : { ok: false, message: "La imagen es demasiado compleja para guardarla. Prueba con una más simple." };
  } catch {
    return { ok: false, message: "No pudimos abrir esa imagen." };
  }
}

/** The base image centered on a transparent square, so the generator keeps its proportions. */
async function squarePng(dataUrl: string, side = 512): Promise<string> {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const c = document.createElement("canvas");
  c.width = c.height = side;
  const k = Math.min(side / bmp.width, side / bmp.height);
  const w = bmp.width * k;
  const h = bmp.height * k;
  c.getContext("2d")?.drawImage(bmp, (side - w) / 2, (side - h) / 2, w, h);
  bmp.close();
  return c.toDataURL("image/png");
}

async function generateVia(base: string, extra: { emotion?: EmotionId; frame?: FrameId }, baseMood: EmotionId): Promise<Outcome<string>> {
  try {
    const res = await fetch("/api/avatars/emotions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: await squarePng(base), baseMood, ...extra }),
    });
    const body = (await res.json().catch(() => null)) as { data?: { image?: string }; error?: { message?: string } } | null;
    if (!res.ok || !body?.data?.image) return { ok: false, message: body?.error?.message ?? "No pudimos generar la imagen. Inténtalo otra vez." };
    const bmp = await createImageBitmap(await (await fetch(body.data.image)).blob());
    const url = fitBitmap(bmp);
    bmp.close();
    return url ? { ok: true, data: url } : { ok: false, message: "La imagen generada es demasiado pesada para guardarla." };
  } catch {
    return { ok: false, message: "No pudimos conectar con el servidor." };
  }
}

/**
 * Asks the server to draw this character with another expression (same character, only the face
 * changes). Costs one image generation. The result is shrunk to fit and comes back as a PNG.
 */
export const generateEmotionImage = (base: string, baseMood: EmotionId, emotion: EmotionId) => generateVia(base, { emotion }, baseMood);

/** Same, for one talking frame (mouth closed, open, round, or eyes closed). Costs one generation. */
export const generateFrameImage = (base: string, baseMood: EmotionId, frame: FrameId) => generateVia(base, { frame }, baseMood);

/** The talking frames that go with a face: only when that face is the avatar's own base picture. */
export function framesFor(a: Pick<Avatar, "source" | "image" | "anim">, src: string): Anim | undefined {
  if (a.source !== "subido" || !a.anim || src !== a.image) return undefined;
  return Object.keys(a.anim).length ? a.anim : undefined;
}
