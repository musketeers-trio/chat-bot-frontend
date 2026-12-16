"use client";

import { companyStore, oneOf } from "./company-store";
import type { Provider, Rules } from "./platform";
import type { Skill } from "./skills";

/**
 * Integrations canvas: one group per app (per key). Each group is the app, its own Maker and what is connected:
 * rules and context feed the app; the AI engine and the skills hang from its Maker. Each skill has its own rules.
 * Where each piece sits is saved too.
 *
 * PROTOTYPE: stored in this browser. What a piece does for one app (its own rules, its own sources) still needs
 * the backend; for now a connected piece uses the company's configuration. See docs/backend-pending.md.
 */

export type SlotKind = "ai" | "know" | "rules" | "skills";
export type NodeKind = "app" | "musk" | SlotKind;
export type Engine = "musk" | Provider;
export type Pt = { x: number; y: number };
/** Rules of one skill inside one app: when and how Maker may use it. */
export type SkillRules = { confirm: boolean; readOnly: boolean; extra: string };
export const EMPTY_SKILL_RULES: SkillRules = { confirm: false, readOnly: false, extra: "" };
export const countSkillRules = (r: SkillRules | undefined) => (r ? Number(r.confirm) + Number(r.readOnly) + (r.extra.trim() ? 1 : 0) : 0);

export type Group = {
  /** The AI that answers for this app: Maker's own engine, or a provider with the company's key */
  ai: Engine | null;
  know: boolean;
  rules: boolean;
  skills: boolean;
  pos: Partial<Record<NodeKind, Pt>>;
};
/** What the person changed for one app. Anything missing follows what the company already has set up. */
export type Saved = Partial<Omit<Group, "pos">> & {
  pos: Group["pos"];
  /** This app's own rules (missing: it follows the company's) */
  rulesSet?: Rules;
  /** Ids of the company's knowledge sources this app uses (missing: all of them) */
  sources?: string[];
  /** Ids of the company's skills this app can use (missing: all the ones that are on) */
  skillIds?: string[];
  /** Rules of each skill in this app, by skill id */
  skillRules?: Record<string, SkillRules>;
  /** Where the person put each skill inside the Skills view (its rules node follows it) */
  skillPos?: Record<string, Pt>;
  /** Layout version: positions saved before the current layout are dropped */
  lv?: number;
};
const LAYOUT = 2;
type Graph = { groups: Record<string, Saved> };

const ENGINES = ["musk", "openai", "anthropic", "google"] as const;
const KINDS: NodeKind[] = ["app", "musk", "ai", "know", "rules", "skills"];

function parse(raw: unknown): Graph {
  const out: Graph = { groups: {} };
  const g = (raw && typeof raw === "object" ? (raw as { groups?: unknown }).groups : null) as Record<string, unknown> | null;
  if (!g || typeof g !== "object") return out;
  for (const [id, v] of Object.entries(g).slice(0, 50)) {
    if (!/^[a-z0-9_-]{1,48}$/i.test(id) || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const pos: Group["pos"] = {};
    const p = (o.pos && typeof o.pos === "object" ? o.pos : {}) as Record<string, unknown>;
    for (const k of o.lv === LAYOUT ? KINDS : []) {
      const pt = p[k] as { x?: unknown; y?: unknown } | undefined;
      if (pt && typeof pt.x === "number" && typeof pt.y === "number" && isFinite(pt.x) && isFinite(pt.y)) pos[k] = { x: Math.max(0, Math.min(4000, pt.x)), y: Math.max(0, Math.min(4000, pt.y)) };
    }
    const saved: Saved = { pos };
    if (o.ai === null) saved.ai = null;
    else if (typeof o.ai === "string") saved.ai = oneOf<Engine>(o.ai, ENGINES, "musk");
    for (const k of ["know", "rules", "skills"] as const) if (typeof o[k] === "boolean") saved[k] = o[k] as boolean;
    const rs = o.rulesSet as Record<string, unknown> | undefined;
    if (rs && typeof rs === "object")
      saved.rulesSet = { onlyMyBusiness: rs.onlyMyBusiness === true, noPrices: rs.noPrices === true, handoff: rs.handoff === true, hidePersonalData: rs.hidePersonalData === true, extra: typeof rs.extra === "string" ? rs.extra.slice(0, 600) : "" };
    if (Array.isArray(o.sources)) saved.sources = o.sources.filter((x): x is string => typeof x === "string").slice(0, 50);
    if (Array.isArray(o.skillIds)) saved.skillIds = o.skillIds.filter((x): x is string => typeof x === "string").slice(0, 100);
    const sr = o.skillRules as Record<string, unknown> | undefined;
    if (sr && typeof sr === "object") {
      saved.skillRules = {};
      for (const [sid, v] of Object.entries(sr).slice(0, 100)) {
        const r = v as Record<string, unknown> | null;
        if (r && typeof r === "object") saved.skillRules[sid] = { confirm: r.confirm === true, readOnly: r.readOnly === true, extra: typeof r.extra === "string" ? r.extra.slice(0, 600) : "" };
      }
    }
    const sp = o.skillPos as Record<string, unknown> | undefined;
    if (sp && typeof sp === "object") {
      saved.skillPos = {};
      for (const [sid, v] of Object.entries(sp).slice(0, 100)) {
        const pt = v as { x?: unknown; y?: unknown } | null;
        if (pt && typeof pt.x === "number" && typeof pt.y === "number" && isFinite(pt.x) && isFinite(pt.y)) saved.skillPos[sid] = { x: Math.max(0, Math.min(4000, pt.x)), y: Math.max(0, Math.min(4000, pt.y)) };
      }
    }
    if (o.lv === LAYOUT) saved.lv = LAYOUT;
    out.groups[id] = saved;
  }
  return out;
}

const store = companyStore("appgraph", 1, parse, { groups: {} } as Graph);
export const useGraph = (companyId: string) => store.useStore(companyId).groups;

/** What a group shows before the person arranges anything: what the company already has set up. */
export type Facts = { ai: Engine | null; know: boolean; rules: boolean; skills: boolean };
export const groupOf = (groups: Record<string, Saved>, keyId: string, facts: Facts): Group => {
  const sv = groups[keyId];
  return { ai: sv && "ai" in sv ? (sv.ai ?? null) : facts.ai, know: sv?.know ?? facts.know, rules: sv?.rules ?? facts.rules, skills: sv?.skills ?? facts.skills, pos: sv?.pos ?? {} };
};

export function patchGroup(companyId: string, keyId: string, patch: Partial<Saved> | ((cur: Saved) => Partial<Saved>)) {
  store.update(companyId, (s) => {
    const cur: Saved = s.groups[keyId] ?? { pos: {} };
    return { groups: { ...s.groups, [keyId]: { ...cur, ...(typeof patch === "function" ? patch(cur) : patch), lv: LAYOUT } } };
  });
}

/**
 * What may be linked to what. Returns the reason in plain words when it may not.
 * Rules and context feed the app; the AI engine and the skills hang from its Maker; the app talks to Maker.
 */
export function linkError(from: NodeKind, to: NodeKind): string | null {
  if (from === to) return "Esas dos piezas no se conectan entre sí.";
  if (from === "musk") return "Arrastra desde la pieza hacia donde se conecta, no desde Maker.";
  if (from === "app") return to === "musk" ? null : "Tu app solo se conecta a Maker.";
  if (from === "ai" || from === "skills") return to === "musk" ? null : "La IA y las skills se conectan a Maker.";
  return to === "app" ? null : "Las reglas y el contexto se conectan a la app, no a Maker.";
}

/** The skills an app uses: the ones it picked, or (until it picks) every skill that is on. */
export const skillsOfApp = (groups: Record<string, Saved>, keyId: string, all: Skill[]): Skill[] => {
  const ids = groups[keyId]?.skillIds;
  return ids ? all.filter((s) => ids.includes(s.id)) : all.filter((s) => s.enabled);
};

export const NEEDS_APP = "Primero agrega una app: crea una key en «Apps». Sin app no hay a qué conectar esto.";

export const countRules = (r: Rules) => (["onlyMyBusiness", "noPrices", "handoff", "hidePersonalData"] as const).filter((k) => r[k]).length + (r.extra.trim() ? 1 : 0);
