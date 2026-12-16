"use client";

/**
 * The company's skills: capabilities of its own app (for example "create a service in SOS") that
 * the assistant may call. Everything goes through /api/backend/skills. The signing secret comes
 * back once, when a skill is created or its secret is rotated, and is never kept here.
 */

export type Outcome<T = undefined> = { ok: true; data: T } | { ok: false; message: string };

export type FieldType = "string" | "number" | "integer" | "boolean";
/** One argument the assistant must pass. The form builds the strict JSON Schema from these. */
export type SkillField = { name: string; type: FieldType; description: string; required: boolean };

export const FIELD_TYPES: Record<FieldType, string> = {
  string: "Texto",
  number: "Número",
  integer: "Número entero",
  boolean: "Sí / No",
};

export type Skill = {
  id: string;
  slug: string;
  description: string;
  url: string;
  schema: Record<string, unknown>;
  timeoutMs: number;
  idempotent: boolean;
  enabled: boolean;
  version: number;
  updatedAt: number;
  /** "mcp" when the skill is a tool read from one of the company's MCP servers. */
  kind: string;
  /** Asks the person before each call. */
  confirm: boolean;
  /** Where an MCP tool comes from; null for the others. */
  mcp: { serverId: string; tool: string } | null;
};

type Wire = {
  id: string;
  slug: string;
  description: string;
  url: string;
  input_schema: Record<string, unknown>;
  timeout_ms: number;
  idempotent: boolean;
  enabled: boolean;
  version: number;
  updated_at: string;
  kind?: string;
  confirm?: boolean;
  mcp?: { server_id: string; tool: string } | null;
};
const toSkill = (w: Wire): Skill => ({
  id: w.id,
  slug: w.slug,
  description: w.description,
  url: w.url,
  schema: w.input_schema,
  timeoutMs: w.timeout_ms,
  idempotent: w.idempotent,
  enabled: w.enabled,
  version: w.version,
  updatedAt: Date.parse(w.updated_at),
  kind: w.kind ?? "http",
  confirm: w.confirm ?? false,
  mcp: w.mcp ? { serverId: w.mcp.server_id, tool: w.mcp.tool } : null,
});

export type SkillDraft = {
  slug: string;
  description: string;
  url: string;
  fields: SkillField[];
  timeoutSeconds: number;
  idempotent: boolean;
};

/** Ready-made skills we suggest: the person only adds the address of their own server. */
export type SkillTemplate = { id: string; title: string; sub: string; draft: Omit<SkillDraft, "url" | "timeoutSeconds" | "idempotent"> & { idempotent?: boolean } };
const f = (name: string, description: string, required = true): SkillField => ({ name, type: "string", description, required });
export const SKILL_TEMPLATES: SkillTemplate[] = [
  { id: "t_pedido", title: "Consultar pedido", sub: "Estado de un envío o compra", draft: { slug: "consultar_pedido", description: "Consulta el estado de un pedido. Úsala cuando la persona pregunte por su envío o compra y tenga el número. No la uses para crear ni cancelar pedidos.", fields: [f("numero_pedido", "Número del pedido")], idempotent: true } },
  { id: "t_cita", title: "Agendar cita", sub: "Reserva fecha y hora", draft: { slug: "agendar_cita", description: "Agenda una cita. Úsala cuando la persona ya dio fecha y hora. No la uses para cancelar ni para consultar disponibilidad.", fields: [f("fecha", "Fecha, por ejemplo 2026-01-15"), f("hora", "Hora, por ejemplo 15:30")] } },
  { id: "t_lead", title: "Captar lead", sub: "Guarda nombre y contacto", draft: { slug: "captar_lead", description: "Guarda los datos de una persona interesada. Úsala cuando haya dejado su nombre y un correo o teléfono. No la uses sin su permiso para ser contactada.", fields: [f("nombre", "Nombre de la persona"), f("contacto", "Correo o teléfono"), f("interes", "Qué le interesa", false)] } },
  { id: "t_ticket", title: "Crear ticket", sub: "Abre un caso de soporte", draft: { slug: "crear_ticket", description: "Abre un ticket de soporte. Úsala cuando el problema no se resolvió en el chat. No la uses para preguntas simples que ya tienen respuesta.", fields: [f("asunto", "Resumen del problema"), f("detalle", "Detalle de lo que pasó", false)] } },
  { id: "t_stock", title: "Consultar inventario", sub: "Disponibilidad de un producto", draft: { slug: "consultar_inventario", description: "Consulta si hay existencias de un producto. Úsala cuando pregunten si hay disponible algo concreto. No la uses para dar precios.", fields: [f("producto", "Nombre o código del producto")], idempotent: true } },
  { id: "t_humano", title: "Escalar a una persona", sub: "Pasa la conversación al equipo", draft: { slug: "escalar_a_humano", description: "Avisa al equipo para que una persona continúe la conversación. Úsala cuando la persona lo pida o esté molesta. No la uses para dudas que Maker puede resolver.", fields: [f("motivo", "Por qué se escala")] } },
];

export type TestReport = { ok: boolean; status: number | null; durationMs: number; message: string };

/* ---------- the strict schema, built from the form ---------- */

export const SLUG = /^[a-z][a-z0-9_]{1,63}$/;
/** Argument names: letters, numbers and _, because every model provider accepts exactly that. */
export const FIELD_NAME = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/;

/**
 * The strict dialect the backend accepts: no extra properties, every property listed in
 * `required`, and an optional one written as a type or `null`.
 */
export function fieldsToSchema(fields: SkillField[]): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const f of fields) {
    const description = f.description.trim();
    properties[f.name] = {
      type: f.required ? f.type : [f.type, "null"],
      ...(description ? { description } : {}),
    };
  }
  return { type: "object", additionalProperties: false, properties, required: fields.map((f) => f.name) };
}

/** The other direction, for editing. `null` when the schema was written by hand with more than the form can show. */
export function schemaToFields(schema: Record<string, unknown>): SkillField[] | null {
  const props = schema.properties;
  if (typeof props !== "object" || props === null) return null;
  const fields: SkillField[] = [];
  for (const [name, raw] of Object.entries(props as Record<string, unknown>)) {
    if (typeof raw !== "object" || raw === null) return null;
    const node = raw as Record<string, unknown>;
    if (Object.keys(node).some((k) => k !== "type" && k !== "description")) return null;
    const t = node.type;
    const base = Array.isArray(t) ? t.find((x) => x !== "null") : t;
    const required = !Array.isArray(t);
    if (base !== "string" && base !== "number" && base !== "integer" && base !== "boolean") return null;
    if (Array.isArray(t) && (t.length !== 2 || !t.includes("null"))) return null;
    fields.push({ name, type: base, description: typeof node.description === "string" ? node.description : "", required });
  }
  return fields;
}

/** What is wrong with the fields, in plain words, or `undefined`. */
export function fieldsProblem(fields: SkillField[]): string | undefined {
  const seen = new Set<string>();
  for (const f of fields) {
    if (!FIELD_NAME.test(f.name)) return `El campo «${f.name || "sin nombre"}» necesita un nombre con letras, números y _ (sin espacios).`;
    if (seen.has(f.name)) return `El campo «${f.name}» está repetido.`;
    seen.add(f.name);
  }
  return fields.length > 30 ? "Máximo 30 campos." : undefined;
}

/** Non-blocking advice: the model reads the description to decide when to use the skill. */
export function descriptionHint(description: string): string | undefined {
  const sentences = description.split(/[.!?]+/).filter((s) => s.trim().length > 3).length;
  return sentences < 3 ? "Escribe al menos tres frases: qué hace, cuándo usarla y cuándo no. Con eso el asistente decide mejor." : undefined;
}

/** What the model receives for the test form: typed values from the typed fields. */
export function testArguments(fields: SkillField[], values: Record<string, string>): { args: Record<string, unknown> } | { error: string } {
  const args: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = (values[f.name] ?? "").trim();
    if (raw === "") {
      if (f.required && f.type !== "boolean") return { error: `Falta el campo «${f.name}».` };
      args[f.name] = f.type === "boolean" && f.required ? false : null;
      continue;
    }
    if (f.type === "string") args[f.name] = raw;
    else if (f.type === "boolean") args[f.name] = raw === "true";
    else {
      const n = Number(raw);
      if (!Number.isFinite(n) || (f.type === "integer" && !Number.isInteger(n))) return { error: `«${f.name}» debe ser un número${f.type === "integer" ? " entero" : ""}.` };
      args[f.name] = n;
    }
  }
  return { args };
}

/* ---------- example data while this app has no /api/backend ---------- */

const designOnlyEarly = process.env.NEXT_PUBLIC_DEMO_LOGIN === "1" && process.env.NODE_ENV !== "production";
let demo = false;
/** True once a call found no backend route: what you see are examples kept in memory. */
export const skillsAreDemo = () => demo;

const example = (id: string, slug: string, description: string, fields: string[], enabled: boolean): Wire => ({
  id,
  slug,
  description,
  url: `https://api.tuapp.com/musk/${slug.replaceAll("_", "-")}`,
  input_schema: fieldsToSchema(fields.map((name) => ({ name, type: "string", description: "", required: true }))),
  timeout_ms: 5000,
  idempotent: false,
  enabled,
  version: 1,
  updated_at: new Date().toISOString(),
});
let examples: Wire[] | undefined;
const EX_KEY = "cb.demoskills.v1";
const loadExamples = (): Wire[] | undefined => {
  if (!designOnlyEarly || typeof localStorage === "undefined") return undefined;
  try {
    const raw = JSON.parse(localStorage.getItem(EX_KEY) ?? "null");
    return Array.isArray(raw) ? (raw as Wire[]) : undefined;
  } catch {
    return undefined;
  }
};
const saveExamples = () => {
  if (!designOnlyEarly || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(EX_KEY, JSON.stringify(examples));
  } catch {
    /* storage full or blocked: the examples just stay in memory */
  }
};

function demoCall(method: string, path: string, body?: unknown): Outcome<unknown> {
  examples ??= loadExamples() ?? [
    example("ej_1", "consultar_pedido", "Consulta el estado de un pedido. Úsala cuando pregunten por un envío. No la uses para crear pedidos.", ["numero_pedido"], true),
    example("ej_2", "agendar_cita", "Agenda una cita. Úsala cuando la persona ya dio fecha y hora. No la uses para cancelar.", ["fecha", "hora"], false),
  ];
  const [, id, action] = path.split("/");
  const b = (body ?? {}) as Partial<Wire>;
  if (action === "test") return { ok: true, data: { ok: false, status: null, duration_ms: 0, message: "Datos de ejemplo: no se envió ninguna llamada porque aún no hay backend." } };
  if (method === "GET") return { ok: true, data: examples };
  if (method === "POST" && !id) {
    if (examples.some((s) => s.slug === b.slug)) return { ok: false, message: "Ya tienes una skill con ese nombre." };
    const skill = { ...example(`ej_${Date.now()}`, b.slug ?? "", "", [], true), ...b } as Wire;
    examples = [skill, ...examples];
    saveExamples();
    return { ok: true, data: { skill, secret: "ejemplo_sin_backend" } };
  }
  const found = examples.find((s) => s.id === id);
  if (!found) return { ok: false, message: "No encontramos esa skill." };
  if (method === "DELETE") {
    examples = examples.filter((s) => s.id !== id);
    saveExamples();
    return { ok: true, data: undefined };
  }
  const skill = method === "PATCH" ? { ...found, ...b, version: found.version + 1, updated_at: new Date().toISOString() } : found;
  examples = examples.map((s) => (s.id === id ? skill : s));
  saveExamples();
  return { ok: true, data: { skill, secret: "ejemplo_sin_backend" } };
}

/* ---------- calls ---------- */

function explain(status: number, error?: { message?: string; details?: { fields?: string[] } }): string {
  const field = error?.details?.fields?.[0];
  if (status === 401) return "Tu sesión expiró. Inicia sesión de nuevo.";
  if (status === 404) return "No encontramos esa skill.";
  if (status === 409) return "Ya tienes una skill con ese nombre.";
  if (status === 422) {
    if (field === "slug") return "El nombre necesita 2 a 64 caracteres: minúsculas, números y _, empezando por una letra.";
    if (field === "description") return "La descripción necesita entre 10 y 2000 caracteres.";
    if (field === "url") return "La dirección debe empezar por https:// y apuntar a un servidor público (no localhost ni redes internas).";
    if (field === "timeout_ms") return "El tiempo máximo debe estar entre 1 y 30 segundos.";
    if (field === "input_schema") return "Los campos no son válidos. Revisa nombres y tipos.";
    if (field === "arguments") return "Los datos de prueba no coinciden con los campos de la skill.";
    if (field === "company") return "Tu empresa no está activa.";
  }
  if (status === 500) return "Las skills no están disponibles en este servidor todavía.";
  return "No pudimos completar la acción. Inténtalo de nuevo.";
}

/** Design-only mode (NEXT_PUBLIC_DEMO_LOGIN): the skills live in this browser, no backend needed. */
const designOnly = designOnlyEarly;

async function call<T>(method: string, path: string, body?: unknown): Promise<Outcome<T>> {
  if (designOnly) {
    demo = true;
    return demoCall(method, path, body) as Outcome<T>;
  }
  try {
    const res = await fetch(`/api/backend/${path}`, {
      method,
      headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => null)) as { data?: T; error?: { message?: string; details?: { fields?: string[] } } } | null;
    // A 404 without the backend's error envelope means the route itself does not exist
    if (res.status === 404 && !json?.error && !process.env.NEXT_PUBLIC_API_URL) {
      demo = true;
      return demoCall(method, path, body) as Outcome<T>;
    }
    if (!res.ok || !json || json.error) return { ok: false, message: explain(res.status, json?.error) };
    return { ok: true, data: json.data as T };
  } catch {
    return { ok: false, message: "No pudimos conectar con el servidor. Inténtalo de nuevo." };
  }
}

export async function listSkills(): Promise<Outcome<Skill[]>> {
  const r = await call<Wire[]>("GET", "skills");
  return r.ok ? { ok: true, data: r.data.map(toSkill) } : r;
}

const bodyOf = (d: SkillDraft) => ({
  description: d.description.trim(),
  url: d.url.trim(),
  input_schema: fieldsToSchema(d.fields),
  timeout_ms: Math.round(d.timeoutSeconds * 1000),
  idempotent: d.idempotent,
});

export async function createSkill(d: SkillDraft): Promise<Outcome<{ skill: Skill; secret: string }>> {
  const r = await call<{ skill: Wire; secret: string }>("POST", "skills", { slug: d.slug.trim(), ...bodyOf(d) });
  return r.ok ? { ok: true, data: { skill: toSkill(r.data.skill), secret: r.data.secret } } : r;
}

/** `keepSchema` leaves the schema as it is (a skill whose schema the form cannot show). */
export async function updateSkill(id: string, d: SkillDraft, keepSchema: boolean): Promise<Outcome<Skill>> {
  const { input_schema, ...rest } = bodyOf(d);
  const r = await call<{ skill: Wire }>("PATCH", `skills/${id}`, keepSchema ? rest : { ...rest, input_schema });
  return r.ok ? { ok: true, data: toSkill(r.data.skill) } : r;
}

export async function setSkillEnabled(id: string, enabled: boolean): Promise<Outcome<Skill>> {
  const r = await call<{ skill: Wire }>("PATCH", `skills/${id}`, { enabled });
  return r.ok ? { ok: true, data: toSkill(r.data.skill) } : r;
}

export const deleteSkill = (id: string) => call("DELETE", `skills/${id}`);

export async function rotateSkillSecret(id: string): Promise<Outcome<{ skill: Skill; secret: string }>> {
  const r = await call<{ skill: Wire; secret: string }>("POST", `skills/${id}/rotate-secret`, {});
  return r.ok ? { ok: true, data: { skill: toSkill(r.data.skill), secret: r.data.secret } } : r;
}

export async function testSkill(id: string, args: Record<string, unknown>): Promise<Outcome<TestReport>> {
  const r = await call<{ ok: boolean; status: number | null; duration_ms: number; message: string }>("POST", `skills/${id}/test`, { arguments: args });
  return r.ok ? { ok: true, data: { ok: r.data.ok, status: r.data.status, durationMs: r.data.duration_ms, message: r.data.message } } : r;
}
