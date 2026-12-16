"use client";

import { companyStore, EMAIL_RE, oneOf, str, uid, type Outcome } from "./company-store";

/**
 * The people of a company: employees and agents (human support staff). The assistants are a
 * third group and live in the Office (lib/assistants.ts).
 *
 * A role decides what a person can open. The company owner (the account that signed up) always
 * has every permission and is not part of this list.
 *
 * PROTOTYPE: stored in this browser. Roles are shown and edited here, but members cannot sign in
 * yet: that needs the backend (see docs/backend-pending.md, "Equipo").
 */

export const PERMS = ["oficina", "dots", "avatares", "keys", "reglas", "conocimiento", "logs", "soporte", "equipo"] as const;
export type Perm = (typeof PERMS)[number];
export const PERM_LABEL: Record<Perm, string> = {
  oficina: "Oficina de asistentes",
  dots: "Dots",
  avatares: "Avatares",
  keys: "Integraciones y keys",
  reglas: "Reglas y límites",
  conocimiento: "Conocimiento de marca",
  logs: "Logs y actividad",
  soporte: "Soporte",
  equipo: "Equipo y permisos",
};

export type Role = "admin" | "gestor" | "lector";
export const ROLES: Record<Role, { label: string; hint: string; perms: readonly Perm[] }> = {
  admin: { label: "Administrador", hint: "Hace todo, incluido el equipo y las keys", perms: PERMS },
  gestor: { label: "Gestor", hint: "Construye: oficina, Dots, avatares, reglas y conocimiento", perms: ["oficina", "dots", "avatares", "reglas", "conocimiento", "logs", "soporte"] },
  lector: { label: "Lector", hint: "Solo mira: logs y soporte", perms: ["logs", "soporte"] },
};
/** What a role brings by default. A person can have more or fewer modules than their role (see `Member.perms`). */
export const roleCan = (role: Role, perm: Perm) => ROLES[role].perms.includes(perm);
/** What this person can open: the modules chosen for them, not just their role. */
export const can = (m: Pick<Member, "perms">, perm: Perm) => m.perms.includes(perm);
/** True when the person's modules differ from what their role brings. */
export const isCustom = (m: Pick<Member, "role" | "perms">) => m.perms.length !== ROLES[m.role].perms.length || ROLES[m.role].perms.some((p) => !m.perms.includes(p));

export type MemberKind = "empleado" | "agente";
export const KINDS: Record<MemberKind, { label: string; hint: string }> = {
  empleado: { label: "Empleado", hint: "Persona de tu equipo que administra el panel" },
  agente: { label: "Agente", hint: "Atiende a los clientes cuando el asistente le pasa la conversación" },
};

export type MemberStatus = "invitado" | "activo" | "pausado";
export const STATUS_LABEL: Record<MemberStatus, string> = { invitado: "Invitado", activo: "Activo", pausado: "Pausado" };

/** `perms` are the modules this person can open. They start from the role and can be changed one by one. */
export type Member = { id: string; name: string; email: string; kind: MemberKind; role: Role; perms: Perm[]; status: MemberStatus; createdAt: number };
type Team = { members: Member[] };

export const MAX_MEMBERS = 200;
const EMPTY: Team = { members: [] };

function parse(raw: unknown): Team {
  const o = (raw && typeof raw === "object" ? raw : {}) as { members?: unknown };
  const seen = new Set<string>();
  const members: Member[] = [];
  for (const r of Array.isArray(o.members) ? o.members.slice(0, MAX_MEMBERS) : []) {
    if (!r || typeof r !== "object") continue;
    const m = r as Record<string, unknown>;
    const email = str(m.email, 120).trim().toLowerCase();
    const id = str(m.id, 40);
    if (!id || !EMAIL_RE.test(email) || seen.has(email)) continue;
    seen.add(email);
    const role = oneOf<Role>(m.role, ["admin", "gestor", "lector"], "lector");
    const perms = Array.isArray(m.perms) ? PERMS.filter((p) => (m.perms as unknown[]).includes(p)) : [...ROLES[role].perms];
    members.push({
      id,
      name: str(m.name, 60).trim() || email.split("@")[0],
      email,
      kind: oneOf<MemberKind>(m.kind, ["empleado", "agente"], "empleado"),
      role,
      perms,
      status: oneOf<MemberStatus>(m.status, ["invitado", "activo", "pausado"], "invitado"),
      createdAt: typeof m.createdAt === "number" ? m.createdAt : 0,
    });
  }
  return { members };
}

const store = companyStore("team", 1, parse, EMPTY);

export const useTeam = (companyId: string) => store.useStore(companyId).members;
export const teamOf = (companyId: string) => store.read(companyId).members;

export function inviteMember(companyId: string, v: { name: string; email: string; kind: MemberKind; role: Role; perms?: Perm[] }, ownerEmail: string): Outcome<Member> {
  const email = v.email.trim().toLowerCase();
  const name = v.name.replace(/\s+/g, " ").trim();
  if (name.length < 2) return { ok: false, message: "Escribe el nombre de la persona." };
  if (!EMAIL_RE.test(email)) return { ok: false, message: "Ese correo no parece válido." };
  if (email === ownerEmail.toLowerCase()) return { ok: false, message: "Ese correo es el del propietario de la cuenta." };
  const list = store.read(companyId).members;
  if (list.some((m) => m.email === email)) return { ok: false, message: "Esa persona ya está en tu equipo." };
  if (list.length >= MAX_MEMBERS) return { ok: false, message: `El equipo llegó al máximo de ${MAX_MEMBERS} personas.` };
  const perms = PERMS.filter((p) => (v.perms ?? ROLES[v.role].perms).includes(p));
  if (perms.length === 0) return { ok: false, message: "Elige al menos un módulo al que pueda entrar." };
  const m: Member = { id: uid("m"), name, email, kind: v.kind, role: v.role, perms, status: "invitado", createdAt: Date.now() };
  if (!store.write(companyId, { members: [m, ...list] })) return { ok: false, message: "No se pudo guardar en este navegador." };
  return { ok: true, data: m };
}

export const updateMember = (companyId: string, id: string, patch: Partial<Pick<Member, "name" | "kind" | "role" | "perms" | "status">>) =>
  store.update(companyId, (t) => ({ members: t.members.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));

export const removeMember = (companyId: string, id: string) => store.update(companyId, (t) => ({ members: t.members.filter((m) => m.id !== id) }));
