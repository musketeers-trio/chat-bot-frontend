"use client";

import { MAX_LOGO_BYTES, useCompanyLogo, appLogoId, saveCompanyLogo } from "@/lib/company-logo";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { apiBaseUrl, apiIsLive, testConnection } from "@/lib/api";
import { listSkills, SKILL_TEMPLATES, skillsAreDemo, type Skill } from "@/lib/skills";
import type { CompanyKnowledge } from "@/lib/knowledge";
import {
  activeKeys,
  createKey,
  keysOf,
  PROVIDERS,
  removeByok,
  revealKey,
  revokeKey,
  saveByok,
  type ApiKey,
  type Company as CompanyT,
  type Platform,
  type Provider,
} from "@/lib/platform";
import { BotAvatar, Character } from "../character/Character";
import {
  IconBrain,
  IconKey,
  IconPulse,
  IconRules,
  IconSparkle,
} from "../icons";
import {
  DockFrame,
  DockSteps,
  FlowCanvas,
  FlowPanel,
  SheetFrame,
  StartCards,
  type StartCard,
  type FlowEdge,
  type FlowLayout,
  type FlowNode,
  type PanelGroup,
  type PanelItem,
} from "./Flow";
import { SkillsTab } from "./Skills";
import { Modal } from "./office/Modal";
import { McpServersTab } from "./McpServers";
import { ApiKeysPanel } from "./ApiKeys";
import { keysFromBackend, listKeys } from "@/lib/keys";
import { getSkillSource, listMcpServers, type McpServer, type SkillSource } from "@/lib/mcp";
import { SkillSourcePicker } from "./SkillSource";
import { ProviderLogo } from "./ProviderLogo";
import { setScopeApp } from "./AppScope";
import { countSkillRules, EMPTY_SKILL_RULES, groupOf, linkError, NEEDS_APP, patchGroup, skillsOfApp, useGraph, type Engine, type Facts, type NodeKind, type SkillRules, type SlotKind } from "@/lib/appgraph";
import { AddSkillPanel, SkillRulesPanel } from "./SkillPanels";
import { ConfirmDialog, DangerBtn, Field, fmtAgo, fmtDate } from "./ui";

/* Integrations: how the company's app, Maker, its AI provider, its brand
   knowledge, its rules and its skills connect, drawn as a flow. Replaces "Keys" and "Tu IA". */

type Go = (s: "conocimiento" | "reglas" | "logs") => void;
type Pane =
  | { kind: "keys" }
  | { kind: "newapp" }
  | { kind: "ia"; provider?: Provider }
  | { kind: "code" }
  | { kind: "skills"; create?: boolean; editId?: string; preset?: string }
  | { kind: "skillrules"; skillId: string }
  | { kind: "addskill" }
  | { kind: "mcp"; create?: boolean }
  | null;

const TONE = {
  app: "#6366f1",
  musk: "#3b52ff",
  know: "#8b5cf6",
  rules: "#10b981",
  logs: "#0ea5e9",
  skills: "#ec4899",
  mcp: "#f97316",
};
const AI_TONE: Record<Provider, string> = {
  openai: "#10a37f",
  anthropic: "#d97757",
  google: "#4285f4",
};

const IconCode = ({ size = 22 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15" />
  </svg>
);
const IconPlus = ({ size = 22 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden
  >
    <path d="M12 5v14M5 12h14" />
  </svg>
);
/** MCP server: a plug */
const IconMcp = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8zM12 17v4" />
  </svg>
);
const IconSkill = ({ size = 22 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z" />
  </svg>
);
/** Desktop workspace: palette | canvas | inspector. Below it, the cards on top and the sheet over the page. */
const WIDE = "(min-width: 1280px)";
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

export function Integrations({
  c,
  p,
  kn,
  go,
  focus,
  onSecret,
}: {
  c: CompanyT;
  p: Platform;
  kn: CompanyKnowledge;
  go: Go;
  focus: "keys" | "ia";
  onSecret: (s: { secret: string; label: string }) => void;
}) {
  // With a real backend the keys come from it; the prototype keeps them in this browser.
  const [realKeys, setRealKeys] = useState<ApiKey[] | null>(null);
  const keys = keysFromBackend() && realKeys !== null ? realKeys : activeKeys(keysOf(p, c.id));
  const ai = c.byok;
  const rulesOn =
    Object.entries(c.rules).filter(([k, v]) => k !== "extra" && v === true)
      .length + (c.rules.extra.trim() ? 1 : 0);
  // Arriving from "Tu IA" (old links, the setup steps) opens the provider form
  const [pane, setPane] = useState<Pane>(
    focus === "ia" ? { kind: "ia" } : null,
  );
  const close = useCallback(() => setPane(null), [setPane]);
  const wide = useWide();

  // Reloaded when a sheet closes, so the node reflects what was just created or paused
  const [skills, setSkills] = useState<Skill[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServer[]>([]);
  // How the company gives Musk its tools; null without a backend (the prototype shows both).
  const [source, setSource] = useState<SkillSource | null>(null);
  const paneOpen = pane !== null;
  useEffect(() => {
    if (paneOpen) return;
    let alive = true;
    void listSkills().then((r) => {
      if (alive && r.ok) setSkills(r.data);
    });
    void listMcpServers().then((r) => {
      if (alive && r.ok) setMcpServers(r.data);
    });
    if (keysFromBackend()) {
      void getSkillSource().then((r) => {
        if (alive && r.ok) setSource(r.data);
      });
      void listKeys().then((r) => {
        if (!alive || !r.ok) return;
        setRealKeys(
          r.data
            .filter((k) => k.revokedAt === null)
            .map((k) => ({ id: k.id, companyId: c.id, label: k.label, prefix: k.prefix, last4: k.last4, createdAt: k.createdAt, createdBy: k.createdBy })),
        );
      });
    }
    return () => {
      alive = false;
    };
  }, [paneOpen, c.id]);
  const reloadSkills = useCallback(() => {
    void listSkills().then((r) => {
      if (r.ok) setSkills(r.data);
    });
  }, []);
  const skillsOn = skills.filter((s) => s.enabled).length;
  const mcpTools = skills.filter((s) => s.mcp).length;
  // On MCP the skills are the tools read from the servers; on the API there are no servers.
  const showMcp = source !== "api";

  // "Probar conexión": the liquid runs along the lines while it checks
  const [test, setTest] = useState<{
    state: "idle" | "testing" | "ok" | "fail";
    info: string;
    at?: number;
  }>({ state: "idle", info: "" });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const runTest = async () => {
    abort.current?.abort();
    abort.current = new AbortController();
    setTest({ state: "testing", info: "" });
    const r = await testConnection(abort.current.signal);
    setTest(
      r.ok
        ? {
            state: "ok",
            info: `${r.ms} ms${r.simulated ? " · simulada, aún sin backend" : ""}`,
            // eslint-disable-next-line react-hooks/purity -- runs when the test answers, not during render
            at: Date.now(),
          }
        : { state: "fail", info: "No hubo respuesta del servidor." },
    );
  };
  const testing = test.state === "testing";

  /* One group per app: the app, its own Maker and what is connected to that Maker. */
  const graph = useGraph(c.id);
  const facts: Facts = {
    ai: ai ? ai.provider : null,
    know: kn.enabled && kn.sources.length > 0,
    rules: rulesOn > 0,
    skills: skillsOn > 0,
  };
  const GH = 520;
  const GW = 728;
  const PH = 118;
  const NW = 168;
  const NH = 148;
  // Rules and context feed the app (above and below it); Maker sits next to the app; the AI engine and the skills hang from Maker
  const DEF: Record<NodeKind, { x: number; y: number }> = {
    know: { x: 0, y: 0 },
    app: { x: 0, y: 174 },
    rules: { x: 0, y: 378 },
    musk: { x: 280, y: 174 },
    ai: { x: 560, y: 110 },
    skills: { x: 560, y: 252 },
  };
  const NARROW: Record<NodeKind, { x: number; y: number }> = {
    know: { x: 0, y: 0 },
    rules: { x: 192, y: 0 },
    app: { x: 96, y: 200 },
    musk: { x: 96, y: 400 },
    ai: { x: 0, y: 600 },
    skills: { x: 192, y: 600 },
  };
  const NGH = 770; // height of one app's group on a phone
  const TOP = 52; // room above the first piece for the pinned control (app picker / back)
  const feeds = (k: SlotKind) => k === "know" || k === "rules";
  const PORT_SIDE: Record<SlotKind, FlowNode["portSide"]> = { know: "bottom", rules: "top", ai: "left", skills: "left" };
  // With many apps the canvas shows one at a time (picked in the selector); with a few, all of them stacked
  const [appSel, setFocus] = useState("all");
  const focused = keys.find((k) => k.id === appSel);
  const groupKeys = focused ? [focused] : keys.length > 3 ? keys.slice(0, 1) : keys;
  const gids = groupKeys.length ? groupKeys.map((k) => k.id) : ["none"];
  // Inside "Skills": the canvas zooms into the skills of one app (and back out)
  const [inside, setInside] = useState<string | null>(null);
  const insideKey = inside ? keys.find((k) => k.id === inside) : undefined;
  // Tocar una app (con dos o más) entra con el mismo zoom a una vista con todas las apps, pequeñas
  const [appsOpen, setAppsOpen] = useState(false);
  const appsShown = appsOpen && keys.length > 1 && !insideKey;
  const [anim, setAnim] = useState<"out" | "in" | "back-out" | "back-in" | null>(null);
  const [org, setOrg] = useState({ x: 50, y: 50 });
  const timers = useRef<number[]>([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((id) => window.clearTimeout(id));
  }, []);
  const zoomTo = (apply: () => void, out: "out" | "back-out", into: "in" | "back-in") => {
    if (anim) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply();
      setPane(null);
      return;
    }
    setAnim(out);
    timers.current.push(
      window.setTimeout(() => {
        apply();
        setPane(null);
        setAnim(into);
      }, 230),
      window.setTimeout(() => setAnim(null), 580),
    );
  };
  const enter = (gid: string) => zoomTo(() => setInside(gid), "out", "in");
  const enterApps = () => zoomTo(() => setAppsOpen(true), "out", "in");
  const leave = () => zoomTo(() => (insideKey ? setInside(null) : setAppsOpen(false)), "back-out", "back-in");
  const nid = (g: string, k: NodeKind) => `${g}|${k}`;
  const split = (id: string): [string, NodeKind] => {
    const i = id.lastIndexOf("|");
    return [id.slice(0, i), id.slice(i + 1) as NodeKind];
  };
  const setSlot = (gid: string, kind: SlotKind, on: boolean, engine?: Engine) => {
    if (gid === "none") return;
    patchGroup(c.id, gid, kind === "ai" ? { ai: on ? (engine ?? "musk") : null } : { [kind]: on });
  };
  const idsOf = (gid: string) => skillsOfApp(graph, gid, skills).map((s) => s.id);
  const connectSkill = (gid: string, id: string) => {
    const ids = idsOf(gid);
    if (!ids.includes(id)) patchGroup(c.id, gid, { skills: true, skillIds: [...ids, id] });
  };
  const disconnectSkill = (gid: string, id: string) => patchGroup(c.id, gid, { skillIds: idsOf(gid).filter((x) => x !== id) });
  const saveSkillRules = (gid: string, id: string, r: SkillRules) => patchGroup(c.id, gid, (cur) => ({ skillRules: { ...cur.skillRules, [id]: r } }));
  const place = (gid: string, kind: NodeKind, x: number, y: number) => {
    if (gid === "none") return;
    patchGroup(c.id, gid, (cur) => ({
      pos: { ...cur.pos, [kind]: { x: Math.max(0, Math.min(GW - NW, Math.round(x))), y: Math.max(0, Math.min(GH - PH, Math.round(y))) } },
    }));
  };
  const editSlot = (kind: SlotKind, gid?: string) => () => {
    if (kind === "ai") return setPane({ kind: "ia" });
    if (kind === "skills") return gid && gid !== "none" ? enter(gid) : setPane({ kind: "skills" });
    if (gid && gid !== "none") setScopeApp(c.id, gid);
    go(kind === "know" ? "conocimiento" : "reglas");
  };

  const layout = (narrow: boolean): FlowLayout => {
    const nodes: FlowNode[] = [];
    const edges: FlowEdge[] = [];
    gids.forEach((gid, gi) => {
      const key = groupKeys[gi];
      const g = groupOf(graph, gid, facts);
      const oy = TOP + gi * (narrow ? NGH : GH);
      const at = (kind: NodeKind) => {
        if (narrow) return { x: NARROW[kind].x, y: oy + NARROW[kind].y, w: 156 };
        const sp = g.pos[kind] ?? DEF[kind];
        return { x: sp.x, y: oy + sp.y, w: NW };
      };
      const live = !!key && !!g.ai;
      nodes.push({
        id: nid(gid, "app"),
        ...at("app"),
        h: NH,
        title: key ? key.label : "Tu app",
        sub: key ? "App" : "Crea tu primera app",
        icon: key ? <IconCode /> : <IconPlus />,
        tone: TONE.app,
        ghost: !key,
        state: key ? (test.state === "ok" ? "live" : test.state === "fail" ? "warn" : undefined) : undefined,
        onClick: () => {
          if (key && keys.length > 1) {
            setFocus(key.id);
            return enterApps();
          }
          setPane({ kind: key ? "keys" : "newapp" });
        },
        label: key ? `App ${key.label}: sus keys` : "Crear tu primera app",
      });
      nodes.push({
        id: nid(gid, "musk"),
        ...at("musk"),
        h: NH,
        title: "Maker",
        sub: testing ? "Probando…" : live ? "En vivo" : key ? "Elige un motor de IA" : "Esperando tu app",
        icon: <BotAvatar size={36} />,
        tone: TONE.musk,
        dark: true,
        state: testing ? "busy" : live ? "live" : "warn",
        onClick: runTest,
        label: "Probar la conexión con Maker",
      });
      edges.push({
        from: nid(gid, "app"),
        to: nid(gid, "musk"),
        color: TONE.app,
        active: testing,
        dashed: !key,
        onEdit: () => setPane({ kind: "code" }),
        editLabel: "Cómo llama tu app a Maker",
      });
      if (!key) return;
      const wire = (kind: SlotKind) => (feeds(kind) ? { from: nid(gid, kind), to: nid(gid, "app") } : { from: nid(gid, "musk"), to: nid(gid, kind) });
      const slot = (kind: SlotKind, n: Omit<FlowNode, "id" | "x" | "y" | "w" | "h" | "port" | "portSide" | "onClick">, edge: Partial<FlowEdge>) => {
        nodes.push({ id: nid(gid, kind), ...at(kind), h: PH, port: true, portSide: PORT_SIDE[kind], onClick: editSlot(kind, gid), ...n });
        edges.push({
          ...wire(kind),
          color: n.tone,
          onEdit: editSlot(kind, gid),
          onRemove: () => setSlot(gid, kind, false),
          removeLabel: "Desconectar de esta app",
          ...edge,
        });
      };
      const empty = (kind: SlotKind, title: string, sub: string, tone: string, onClick: () => void) => {
        nodes.push({ id: nid(gid, kind), ...at(kind), h: PH, title, sub, icon: <IconPlus size={20} />, tone, ghost: true, onClick, label: `${title}: ${sub}` });
        edges.push({ ...wire(kind), color: tone, dashed: true });
      };
      if (!g.ai) empty("ai", "Conecta una IA", "Arrastra OpenAI, Anthropic…", "#f59e0b", () => setPane({ kind: "ia" }));
      if (!g.skills) empty("skills", "Skills", "Arrastra o toca para agregar", TONE.skills, () => setSlot(gid, "skills", true));
      if (!g.know) empty("know", "Contexto", "Arrastra o toca para agregar", TONE.know, () => setSlot(gid, "know", true));
      if (!g.rules) empty("rules", "Reglas", "Arrastra o toca para agregar", TONE.rules, () => setSlot(gid, "rules", true));
      if (g.ai) {
        const own = g.ai === "musk";
        const hasKey = !own && ai?.provider === g.ai;
        slot(
          "ai",
          {
            title: own ? "Motor de Maker" : PROVIDERS[g.ai as Provider].label,
            sub: own ? "Incluido, sin tu key" : hasKey ? ai!.model : "Falta tu key",
            icon: own ? <IconBrain size={24} /> : <ProviderLogo provider={g.ai as Provider} size={26} />,
            tone: own ? TONE.musk : AI_TONE[g.ai as Provider],
            ghost: !own && !hasKey,
            state: own || hasKey ? "live" : "warn",
            label: own ? "Motor de IA incluido de Maker" : `Proveedor de IA: ${PROVIDERS[g.ai as Provider].label}`,
          },
          { active: testing, dashed: !own && !hasKey, editLabel: "Cambiar motor o modelo" },
        );
      }
      if (g.skills) {
        const onN = skillsOfApp(graph, gid, skills).filter((s) => s.enabled).length;
        slot(
          "skills",
          {
            title: "Skills",
            sub: onN
              ? `${onN} ${onN === 1 ? "activa" : "activas"}${source === "mcp" ? " · por MCP" : ""}${skillsAreDemo() ? " · ejemplo" : ""}`
              : source === "mcp" && mcpTools > 0
                ? "Activa las herramientas de tu servidor"
                : "Sin skills activas",
            icon: <IconSkill />,
            tone: TONE.skills,
            ghost: !onN,
            badge: "Abrir",
            label: `Skills de ${key.label}: abrir y ver cada una`,
          },
          { dashed: !onN, editLabel: "Ver las skills de esta app" },
        );
      }
      if (g.know)
        slot(
          "know",
          {
            title: "Contexto",
            sub: !kn.enabled ? (kn.requestedAt ? "Beta pedida" : "Beta") : kn.sources.length ? `${kn.sources.length} ${kn.sources.length === 1 ? "fuente" : "fuentes"}` : "Sin fuentes",
            icon: <IconSparkle size={22} />,
            tone: TONE.know,
            ghost: !kn.enabled || !kn.sources.length,
            badge: "Beta",
            state: kn.learning ? "busy" : kn.profile ? "live" : undefined,
            label: "Contexto de marca",
          },
          { active: kn.learning, dashed: !kn.enabled || !kn.sources.length, editLabel: "Fuentes de contexto" },
        );
      if (g.rules)
        slot(
          "rules",
          {
            title: "Reglas",
            sub: rulesOn ? `${rulesOn} ${rulesOn === 1 ? "activa" : "activas"}` : "Sin reglas",
            icon: <IconRules size={22} />,
            tone: TONE.rules,
            ghost: !rulesOn,
            label: "Reglas y límites",
          },
          { dashed: !rulesOn, editLabel: "Editar reglas" },
        );
    });
    return narrow
      ? { width: 348, height: TOP + gids.length * NGH - 22, nodes, edges: edges.map((e) => ({ ...e, onRemove: undefined })) }
      : { width: GW, height: TOP + gids.length * GH - (GH - 500), fitHeight: TOP + 500, nodes, edges };
  };

  /** The skills of one app, zoomed in: Maker → each skill ← its own rules. */
  const skillsLayout = (narrow: boolean): FlowLayout => {
    const key = insideKey!;
    const gid = key.id;
    const on = new Set(idsOf(gid));
    const ROW = 142;
    const w = narrow ? 156 : NW;
    const sx = narrow ? 0 : 280;
    const rx = narrow ? 192 : 560;
    // every skill of the company is here; the connected ones are solid, the rest wait to be connected
    const rows = skills.length + 1; // +1: the new-skill slot
    const height = TOP + Math.max(NH, (rows + 1) * ROW - 24);
    const nodes: FlowNode[] = [];
    const edges: FlowEdge[] = [];
        if (!narrow) {
      nodes.push({ id: "hub", x: 0, y: Math.round((height + TOP - NH) / 2), w: NW, h: NH, title: "Maker", sub: `en ${key.label}`, icon: <BotAvatar size={36} />, tone: TONE.musk, dark: true, state: "live" });
    }
    skills.forEach((s, i) => {
      const sp = graph[gid]?.skillPos?.[s.id];
      const y = sp?.y ?? TOP + i * ROW;
      const x1 = sp?.x ?? sx;
      const x2 = x1 + (rx - sx);
      const isOn = on.has(s.id);
      const rc = countSkillRules(graph[gid]?.skillRules?.[s.id]);
      nodes.push({ id: `s:${s.id}`, group: s.id, x: x1, y, w, h: PH, title: s.slug, sub: !isOn ? "No conectada a esta app" : s.enabled ? s.description || "Activa" : "Apagada", icon: <IconSkill />, tone: TONE.skills, ghost: !isOn || !s.enabled, state: isOn ? (s.enabled ? "live" : "warn") : undefined, onClick: () => setPane({ kind: "skills", editId: s.id }), label: `Skill ${s.slug}: editarla` });
      nodes.push({ id: `r:${s.id}`, group: s.id, x: x2, y, w, h: PH, title: "Reglas", sub: rc ? `${rc} ${rc === 1 ? "activa" : "activas"}` : "Arrastra una regla aquí", icon: rc ? <IconRules size={22} /> : <IconPlus size={20} />, tone: TONE.rules, ghost: !rc, onClick: () => setPane({ kind: "skillrules", skillId: s.id }), label: `Reglas de la skill ${s.slug}` });
      if (!narrow) edges.push(isOn
        ? { from: "hub", to: `s:${s.id}`, color: TONE.skills, onEdit: () => setPane({ kind: "skills", editId: s.id }), editLabel: "Editar la skill", onRemove: () => disconnectSkill(gid, s.id), removeLabel: "Quitar de esta app" }
        : { from: "hub", to: `s:${s.id}`, color: TONE.skills, dashed: true, onEdit: () => connectSkill(gid, s.id), editLabel: "Conectar a esta app" });
      edges.push({ from: `r:${s.id}`, to: `s:${s.id}`, color: TONE.rules, dashed: !rc, onEdit: () => setPane({ kind: "skillrules", skillId: s.id }), editLabel: "Editar las reglas de esta skill" });
    });
    nodes.push({ id: "add", x: sx, y: TOP + skills.length * ROW, w, h: PH, title: "Nueva skill", sub: "Algo que tu app sabe hacer", icon: <IconPlus size={20} />, tone: TONE.skills, ghost: true, onClick: () => setPane({ kind: "skills", create: true }), label: "Crear una skill" });
    if (!narrow) edges.push({ from: "hub", to: "add", color: TONE.skills, dashed: true });
    const maxY = Math.max(height, ...nodes.map((n) => n.y + (n.h ?? PH) + 24));
    const maxX = Math.max(GW, ...nodes.map((n) => n.x + (n.w ?? NW) + 24));
    return { width: narrow ? 348 : maxX, height: maxY, fitHeight: Math.min(maxY, TOP + 6 * ROW - 24), nodes, edges };
  };

  /** Every app of the company as a small card, after the depth zoom from one of them. */
  const appsLayout = (narrow: boolean): FlowLayout => {
    const AW = 168;
    const AH = 112;
    const GAP = 28;
    const COLS = narrow ? 1 : Math.min(4, Math.max(2, Math.ceil(Math.sqrt(keys.length))));
    const nodes: FlowNode[] = keys.map((k, i) => {
      const n = idsOf(k.id).length;
      return {
        id: `a:${k.id}`,
        x: narrow ? 96 : 24 + (i % COLS) * (AW + GAP),
        y: TOP + Math.floor(i / COLS) * (AH + GAP),
        w: AW,
        h: AH,
        title: k.label,
        sub: `${n} ${n === 1 ? "skill" : "skills"}`,
        icon: <IconCode />,
        tone: TONE.app,
        onClick: () => {
          setFocus(k.id);
          setPane({ kind: "keys" });
        },
        label: `App ${k.label}: sus keys`,
      };
    });
    const rows = Math.ceil(keys.length / COLS);
    const height = TOP + rows * (AH + GAP);
    return { width: narrow ? 348 : 24 + COLS * (AW + GAP), height, fitHeight: height, nodes, edges: [] };
  };

  /** Dragging a handle from a piece onto where it connects: rules and context onto an app, the AI and skills onto its Maker. */
  const connect = (fromId: string, toId: string): string | null => {
    const [fg, fk] = split(fromId);
    const [tg, tk] = split(toId);
    const err = linkError(fk, tk);
    if (err) return err;
    if (tg === "none") return NEEDS_APP;
    if (fk === "app") return null;
    if (fg === tg) return "Ya está conectado ahí.";
    const slotKind = fk as SlotKind;
    const g = groupOf(graph, fg, facts);
    if (slotKind === "skills") {
      patchGroup(c.id, tg, { skills: true, skillIds: idsOf(fg) });
      setSlot(fg, "skills", false);
      return null;
    }
    const engine = slotKind === "ai" ? (g.ai ?? "musk") : undefined;
    setSlot(tg, slotKind, true, engine);
    setSlot(fg, slotKind, false);
    return null;
  };
  const canConnectTo = (fromId: string, toId: string) => {
    const [, fk] = split(fromId);
    const [tg, tk] = split(toId);
    return linkError(fk, tk) === null && tg !== "none";
  };
  /** Inside Skills: a skill and its rules move as one; the position is saved for this app. */
  const moveInside = (id: string, x: number, y: number) => {
    if (!insideKey || id === "hub" || id === "add") return;
    const sid = id.slice(2);
    const px = id.startsWith("r:") ? x - 280 : x;
    patchGroup(c.id, insideKey.id, (cur) => ({ skillPos: { ...cur.skillPos, [sid]: { x: Math.max(0, Math.round(px)), y: Math.max(0, Math.round(y)) } } }));
  };
  const moveNode = (id: string, x: number, y: number) => {
    const [gid, kind] = split(id);
    const gi = Math.max(0, gids.indexOf(gid));
    place(gid, kind, x, y - gi * GH - TOP);
  };
  /** A palette tile was released over the canvas: it connects to the app group under it. */
  const dropAt = (item: PanelItem, x: number, y: number): string | null => {
    const d = item.drop;
    if (!d) return null;
    if (insideKey) {
      if (d.kind === "skill-template" && d.value) {
        setPane({ kind: "skills", create: true, preset: d.value });
        return null;
      }
      if (d.kind === "skill-rule" && d.value) {
        if (!skills.length) return "Primero crea una skill para ponerle reglas.";
        const s = skills[Math.max(0, Math.min(skills.length - 1, Math.floor((y - TOP) / 142)))];
        if (d.value === "extra") {
          setPane({ kind: "skillrules", skillId: s.id });
          return null;
        }
        const cur = graph[insideKey.id]?.skillRules?.[s.id] ?? EMPTY_SKILL_RULES;
        saveSkillRules(insideKey.id, s.id, { ...cur, [d.value]: true });
        connectSkill(insideKey.id, s.id);
      }
      return null;
    }
    if (!groupKeys.length) return NEEDS_APP;
    const gi = Math.max(0, Math.min(gids.length - 1, Math.floor((y - TOP) / GH)));
    const gid = gids[gi];
    const kind = d.kind as SlotKind;
    if (kind === "skills" && d.value) {
      connectSkill(gid, d.value);
      return null;
    }
    setSlot(gid, kind, true, kind === "ai" ? ((d.value as Engine) ?? "musk") : undefined);
    if (kind === "ai" && d.value && d.value !== "musk" && ai?.provider !== d.value) setPane({ kind: "ia", provider: d.value as Provider });
    return null;
  };

  const done = { keys: keys.length > 0, ai: !!ai, test: test.state === "ok" };
  const allDone = done.keys && done.ai;

  const ALL_SKILLS = { id: "*", slug: "todas las skills", description: "", enabled: true } as unknown as Skill;
  const paneSkill = pane?.kind === "skillrules" ? (pane.skillId === "*" ? ALL_SKILLS : skills.find((s) => s.id === pane.skillId)) : undefined;
  const view = !pane || pane.kind === "newapp"
    ? null
    : pane.kind === "keys"
      ? {
          title: "Keys de tu app",
          sub: "Con una key tu app le habla a Maker. Puedes copiarla cuando la necesites mientras esté activa.",
          icon: <IconKey size={22} />,
          tone: TONE.app,
          body: keysFromBackend() ? (
            <ApiKeysPanel onSecret={(s) => (onSecret(s), close())} />
          ) : (
            <KeysPanel c={c} p={p} onSecret={(s) => (onSecret(s), close())} bare mode="list" onNew={() => setPane({ kind: "newapp" })} />
          ),
        }
      : pane.kind === "ia"
        ? {
            title: "Tu proveedor de IA",
            sub: "Maker usa tu propia key para generar las respuestas: el consumo va a tu cuenta con el proveedor.",
            icon: <IconBrain size={22} />,
            tone: pane.provider
              ? AI_TONE[pane.provider]
              : ai
                ? AI_TONE[ai.provider]
                : "#f59e0b",
            body: (
              <ProviderTab
                key={pane.provider ?? "current"}
                c={c}
                initial={pane.provider}
              />
            ),
          }
        : pane.kind === "skillrules"
          ? {
              title: paneSkill ? (paneSkill.id === "*" ? "Reglas de todas las skills" : `Reglas de ${paneSkill.slug}`) : "Reglas de la skill",
              sub: insideKey ? (paneSkill?.id === "*" ? `Valen para cualquier skill que Maker use en ${insideKey.label}.` : `Solo cuando Maker use esta skill en ${insideKey.label}.`) : "",
              icon: <IconRules size={22} />,
              tone: TONE.rules,
              body:
                paneSkill && insideKey ? (
                  <SkillRulesPanel
                    key={paneSkill.id}
                    skill={paneSkill}
                    rules={graph[insideKey.id]?.skillRules?.[paneSkill.id]}
                    onSave={(r) => (saveSkillRules(insideKey.id, paneSkill.id, r), paneSkill.id !== "*" && connectSkill(insideKey.id, paneSkill.id))}
                    onRemove={paneSkill.id !== "*" && idsOf(insideKey.id).includes(paneSkill.id) ? () => (disconnectSkill(insideKey.id, paneSkill.id), close()) : undefined}
                  />
                ) : (
                  <p className="text-sm text-muted">Esta skill ya no existe.</p>
                ),
            }
          : pane.kind === "addskill"
            ? {
                title: "Conectar una skill",
                sub: insideKey ? `Elige qué skills puede usar Maker en ${insideKey.label}.` : "",
                icon: <IconSkill />,
                tone: TONE.skills,
                body: insideKey ? (
                  <AddSkillPanel
                    available={skills.filter((s) => !idsOf(insideKey.id).includes(s.id))}
                    total={skills.length}
                    onConnect={(id) => connectSkill(insideKey.id, id)}
                    onCreate={() => setPane({ kind: "skills", create: true })}
                  />
                ) : null,
              }
        : pane.kind === "skills"
          ? {
              title: "Skills",
              sub: "Lo que Maker puede hacer en tu app cuando alguien se lo pide en el chat.",
              icon: <IconSkill />,
              tone: TONE.skills,
              body: <SkillsTab canCreate={source !== "mcp"} onChange={reloadSkills} key={`${pane.editId ?? (pane.create ? "new" : "list")}${pane.preset ?? ""}`} startNew={pane.create} editId={pane.editId} preset={pane.preset} />,
            }
          : pane.kind === "mcp"
            ? {
                title: "Servidores MCP",
                sub: "Musk lee las herramientas de tu servidor MCP y las convierte en skills.",
                icon: <IconMcp />,
                tone: TONE.mcp,
                body: <McpServersTab startNew={pane.create} onOpenSkills={() => setPane({ kind: "skills" })} />,
              }
            : {
              title: "Conecta tu app",
              sub: "Haz la llamada desde tu servidor, nunca desde el navegador de tus usuarios.",
              icon: <IconCode />,
              tone: TONE.app,
              body: <Connection />,
            };

  const cards: StartCard[] = [
    {
      id: "keys",
      icon: <IconKey size={22} />,
      tone: TONE.app,
      title: done.keys ? "Tus keys" : "Crea una key para tu app",
      meta: done.keys
        ? `${keys.length} ${keys.length === 1 ? "activa" : "activas"}`
        : "Paso 1",
      done: done.keys,
      onClick: () => setPane({ kind: done.keys ? "keys" : "newapp" }),
    },
    {
      id: "ai",
      icon: <IconBrain size={22} />,
      tone: ai ? AI_TONE[ai.provider] : "#f59e0b",
      title: ai
        ? `${PROVIDERS[ai.provider].label} conectado`
        : "Conecta tu proveedor de IA",
      meta: ai ? ai.model : "Paso 2",
      done: done.ai,
      onClick: () => setPane({ kind: "ia" }),
    },
    {
      id: "test",
      icon: <IconPulse size={22} />,
      tone: TONE.rules,
      title: "Prueba que todo llega",
      meta:
        test.state === "ok"
          ? `Conectado · ${test.info}`
          : test.state === "fail"
            ? "Falló la última prueba"
            : allDone
              ? "Listo para probar"
              : "Cuando tengas los dos",
      done: done.test,
      onClick: runTest,
    },
  ];

  /** Palette inside "Skills": the company's skills this app does not use yet. */
  const openFirstRules = () => { if (skills[0]) setPane({ kind: "skillrules", skillId: skills[0].id }); };
  const insideGroups: PanelGroup[] = insideKey
    ? [
        {
          id: "sk",
          title: "Skills",
          short: "Skills",
          icon: <IconSkill size={19} />,
          items: [
            { id: "skill-new", add: true, title: "Nueva skill", sub: "Algo que tu app sabe hacer", icon: <IconPlus size={18} />, tone: TONE.skills, onPick: () => setPane({ kind: "skills", create: true }) },
            ...SKILL_TEMPLATES.filter((x) => !skills.some((s) => s.slug === x.draft.slug)).map((x) => ({
              id: x.id,
              title: x.title,
              sub: x.sub,
              icon: <IconSkill size={18} />,
              tone: TONE.skills,
              tag: "Sugerida",
              drop: { kind: "skill-template", value: x.id },
              onPick: () => setPane({ kind: "skills", create: true, preset: x.id }),
            })),
          ],
        },
        {
          id: "sr",
          title: "Reglas",
          short: "Reglas",
          icon: <IconRules size={19} />,
          items: [
            { id: "rule-confirm", title: "Pedir confirmación", sub: "Antes de usar la skill", icon: <IconRules size={18} />, tone: TONE.rules, drop: { kind: "skill-rule", value: "confirm" }, onPick: openFirstRules },
            { id: "rule-readonly", title: "Solo consultar", sub: "No cambia nada en tu app", icon: <IconRules size={18} />, tone: TONE.rules, drop: { kind: "skill-rule", value: "readOnly" }, onPick: openFirstRules },
            { id: "rule-extra", title: "Regla propia", sub: "Cuándo usarla y cuándo no", icon: <IconRules size={18} />, tone: TONE.rules, drop: { kind: "skill-rule", value: "extra" }, onPick: openFirstRules },
          ],
        },
      ]
    : [];

  return (
    <div className="grid gap-5 wsroot">
      {!wide && (
        <StartCards
          musk={
            <Character
              state={testing ? "thinking" : "idle"}
              mood={allDone ? "happy" : "neutral"}
              size={92}
              interactive={false}
              label="Maker"
            />
          }
          cards={cards}
        />
      )}

      <div className="flowwrap">
        <FlowCanvas
          key={insideKey ? `canvas-in:${insideKey.id}` : appsShown ? "canvas-apps" : "canvas-main"}
          label={insideKey ? `Skills de ${insideKey.label}` : appsShown ? "Tus apps" : "Cómo se conecta tu asistente"}
          anim={anim}
          origin={org}
          onOrigin={(x, y) => setOrg({ x, y })}
          corner={
            insideKey ? (
              <div className="zoomnav">
                <button type="button" className="skback" onClick={leave}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="m15 6-6 6 6 6" />
                  </svg>
                  {insideKey.label}
                </button>
                <span aria-hidden>/</span>
                <strong>Skills</strong>
              </div>
            ) : appsShown ? (
              <div className="zoomnav">
                <button type="button" className="skback" onClick={leave}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="m15 6-6 6 6 6" />
                  </svg>
                  Conexión
                </button>
                <span aria-hidden>/</span>
                <strong>Apps</strong>
              </div>
            ) : keys.length > 1 ? (
        <div className="appfocus">
          <label htmlFor="appfocus-sel">App en el lienzo</label>
          <select id="appfocus-sel" className="input" value={focused ? appSel : keys.length > 3 ? keys[0].id : "all"} onChange={(e) => setFocus(e.target.value)}>
            {keys.length <= 3 && <option value="all">Todas ({keys.length})</option>}
            {keys.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
            ) : undefined
          }
          layout={insideKey ? skillsLayout : appsShown ? appsLayout : layout}
          movable={!appsShown}
          onMove={insideKey ? moveInside : appsShown ? undefined : moveNode}
          onConnect={insideKey || appsShown ? undefined : connect}
          canConnect={insideKey || appsShown ? undefined : canConnectTo}
          onDropAt={appsShown ? undefined : dropAt}
          run={
            insideKey || appsShown
              ? undefined
              : {
                  label: testing ? "Probando…" : "Probar conexión",
                  onClick: runTest,
                  busy: testing,
                }
          }
          status={
            appsShown
              ? "Toca una app para ver sus keys. Vuelve a Conexión para ver el canvas completo."
              : insideKey
              ? idsOf(insideKey.id).length
                ? "Las conectadas van en sólido. Cada skill tiene sus propias reglas; toca una para verla o editarla."
                : (skills.length ? "Estas son todas tus skills. Arrastra una regla de la paleta sobre una skill para ponérsela." : "Aún no tienes skills. Crea una y luego ponle reglas.")
              : test.state === "ok"
              ? `Conectado · ${test.info}${test.at ? ` · ${fmtAgo(test.at)}` : ""}`
              : test.state === "fail"
                ? test.info
                : !keys.length
                  ? "Empieza por crear una key para tu app."
                  : !ai
                    ? "Falta conectar tu proveedor de IA."
                    : groupKeys.length > 1 ? "Arrastra piezas hasta una app. Arrastra el fondo para ver las demás." : "Arrastra piezas desde la paleta hasta una app."
          }
          tools={[
            {
              label: "Código para tu servidor",
              icon: <IconCode size={18} />,
              onClick: () => setPane({ kind: "code" }),
            },
            {
              label: "Ver logs",
              icon: <IconPulse size={18} />,
              onClick: () => go("logs"),
            },
          ]}
        />
        <FlowPanel
          key={insideKey ? "panel-in" : "panel-main"}
          tiles={wide}
          title="Agrega o cambia"
          groups={insideKey ? insideGroups : [
            {
              id: "con",
              title: "Tu app",
              short: "Apps",
              icon: <IconKey size={19} />,
              items: [
                {
                  id: "key",
                  add: true,
                  title: "Nueva app",
                  sub: "Ponle nombre y crea su key",
                  icon: <IconKey size={18} />,
                  tone: TONE.app,
                  onPick: () => setPane({ kind: "newapp" }),
                },
                {
                  id: "code",
                  title: "Código para tu servidor",
                  sub: "La llamada lista para copiar",
                  icon: <IconCode size={18} />,
                  tone: TONE.app,
                  onPick: () => setPane({ kind: "code" }),
                },
              ],
            },
            {
              id: "skills",
              title: "Skills",
              icon: <IconSkill size={19} />,
              items: [
                {
                  id: "skills-widget",
                  title: "Skills",
                  sub: source === "mcp" ? "Las herramientas de tus servidores MCP" : "Lo que Maker puede hacer en esa app. Entra para crearlas",
                  icon: <IconSkill size={18} />,
                  tone: TONE.skills,
                  drop: { kind: "skills" },
                  onPick: () => setPane({ kind: "skills" }),
                },
              ],
            },
            ...(showMcp
              ? [
                  {
                    id: "mcp",
                    title: "Servidores MCP",
                    short: "MCP",
                    icon: <IconMcp size={19} />,
                    items: [
                      {
                        id: "mcp-new",
                        add: true,
                        title: "Conectar servidor",
                        sub: "Una dirección, todas sus herramientas",
                        icon: <IconPlus size={18} />,
                        tone: TONE.mcp,
                        onPick: () => setPane({ kind: "mcp", create: true }),
                      },
                      ...mcpServers.map((m) => ({
                        id: m.id,
                        title: m.slug,
                        sub: m.url,
                        icon: <IconMcp size={18} />,
                        tone: TONE.mcp,
                        tag: "Conectado",
                        drop: { kind: "skills" },
                        onPick: () => setPane({ kind: "mcp" }),
                      })),
                    ],
                  },
                ]
              : []),
            {
              id: "ctx",
              title: "Reglas y contexto",
              short: "Reglas",
              icon: <IconRules size={19} />,
              items: [
                {
                  id: "ctx-rules",
                  title: "Reglas",
                  sub: "Qué puede y qué no puede hacer Maker en esa app",
                  icon: <IconRules size={18} />,
                  tone: TONE.rules,
                  drop: { kind: "rules" },
                  onPick: () => go("reglas"),
                },
                {
                  id: "ctx-know",
                  title: "Contexto",
                  sub: "Lo que Maker sabe de tu marca",
                  icon: <IconSparkle size={18} />,
                  tone: TONE.know,
                  tag: "Beta",
                  drop: { kind: "know" },
                  onPick: () => go("conocimiento"),
                },
              ],
            },
            {
              id: "ai",
              title: "Proveedor de IA",
              short: "IA",
              icon: <IconBrain size={19} />,
              items: [
                {
                  id: "musk-engine",
                  title: "Motor de Maker",
                  sub: "Incluido: sin tu key ni cuenta de proveedor",
                  icon: <IconBrain size={18} />,
                  tone: TONE.musk,
                  tag: "Incluido",
                  drop: { kind: "ai", value: "musk" },
                  onPick: () => setPane({ kind: "ia" }),
                },
                ...(Object.keys(PROVIDERS) as Provider[]).map((pv) => ({
                id: pv,
                title: PROVIDERS[pv].label,
                sub:
                  ai?.provider === pv
                    ? `Conectado · ${ai.model}`
                    : PROVIDERS[pv].models.join(", "),
                icon: <ProviderLogo provider={pv} size={20} />,
                tone: AI_TONE[pv],
                tag: ai?.provider === pv ? "Con tu key" : undefined,
                drop: { kind: "ai", value: pv },
                onPick: () => setPane({ kind: "ia", provider: pv }),
              })),
              ],
            },
          ]}
        />
        {wide && (
          <aside className="fdock sheet glass" aria-label="Inspector">
            {view ? (
              <DockFrame
                key={pane?.kind}
                title={view.title}
                sub={view.sub}
                icon={view.icon}
                tone={view.tone}
                onClose={close}
              >
                {view.body}
              </DockFrame>
            ) : (
              <DockSteps
                cards={cards}
                allDone={allDone}
                testing={testing}
                onTest={runTest}
                onCode={() => setPane({ kind: "code" })}
              />
            )}
          </aside>
        )}
      </div>

      {pane?.kind === "newapp" && (
        <Modal title="Nueva app" subtitle="Ponle logo y nombre. Después recibes su key, que se muestra completa una sola vez." onClose={close} labelId="apps-title">
          <KeysPanel c={c} p={p} onSecret={(s) => (onSecret(s), close())} bare mode="create" />
        </Modal>
      )}

      {source !== null && <SkillSourcePicker value={source} onChange={setSource} />}

      {!wide && view && (
        <SheetFrame
          title={view.title}
          sub={view.sub}
          icon={view.icon}
          tone={view.tone}
          onClose={close}
        >
          {view.body}
        </SheetFrame>
      )}
    </div>
  );
}

/* Keys + how to connect */
/** One key: name and masked value, copy (active keys) and revoke. Copy asks for the secret only when pressed. */
/** The app's logo, changeable any time: click it to pick another image. */
function LogoButton({ logoId, name, onError }: { logoId: string; name: string; onError: (m: string) => void }) {
  const src = useCompanyLogo(logoId);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        tabIndex={-1}
        aria-label={`Logo de ${name}`}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (f.size > MAX_LOGO_BYTES) return onError("Usa una imagen PNG, JPG, WebP o SVG de menos de 4 MB.");
          void saveCompanyLogo(logoId, f).then((err) => onError(err ?? ""));
        }}
      />
      <button
        type="button"
        className="group relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border"
        style={{ borderColor: "var(--glass-border)", background: "var(--glass-solid)" }}
        aria-label={src ? `Cambiar el logo de ${name}` : `Subir el logo de ${name}`}
        data-tip={src ? "Cambiar logo" : "Subir logo"}
        data-tip-pos="top"
        onClick={() => ref.current?.click()}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" width={34} height={34} style={{ objectFit: "contain", maxWidth: 34, maxHeight: 34 }} />
        ) : (
          <span aria-hidden className="text-base font-semibold text-muted">
            {name.trim().charAt(0).toUpperCase() || "+"}
          </span>
        )}
        <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/45 text-[11px] font-semibold text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
          Cambiar
        </span>
      </button>
    </>
  );
}

function KeyRow({ k, logoId, children }: { k: ApiKey; logoId?: string; children: React.ReactNode }) {
  const [state, setState] = useState<"idle" | "ok" | "err">("idle");
  const [msg, setMsg] = useState("");
  const [logoMsg, setLogoMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const flash = (s: "ok" | "err", m = "") => {
    setState(s);
    setMsg(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), s === "ok" ? 1800 : 5000);
  };
  const copy = async () => {
    const r = await revealKey(k.id);
    if (!r.ok) return flash("err", r.message);
    try {
      await navigator.clipboard.writeText(r.secret);
      flash("ok");
    } catch {
      flash("err", "No pude copiar. Revisa los permisos del portapapeles de tu navegador.");
    }
  };
  return (
    <div className="kkey">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {logoId && <LogoButton logoId={logoId} name={k.label} onError={setLogoMsg} />}
        <div className="min-w-0">
        <p className="truncate text-[15px] font-medium">{k.label}</p>
        {state === "err" ? (
          <p className="text-[12.5px] text-[var(--danger,#e11d48)]" role="alert">
            {msg}
          </p>
        ) : (
          <p className="secret truncate text-[13px] text-muted" title={k.createdBy === "super" ? "Emitida por Maker" : "Creada por ti"}>
            {k.prefix}…{k.last4}
          </p>
        )}
        {logoMsg && (
          <p className="text-[12.5px] text-[var(--danger,#e11d48)]" role="alert">
            {logoMsg}
          </p>
        )}
        </div>
      </div>
      <div className="kkey__end">
        {!k.revokedAt && (
          <button type="button" className="cbtn kcopy" data-ok={state === "ok" || undefined} aria-label={state === "ok" ? "Key copiada" : `Copiar la key ${k.label}`} data-tip={state === "ok" ? "¡Copiada!" : "Copiar key"} data-tip-pos="top" onClick={copy}>
            {state === "ok" ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="9" y="9" width="11" height="11" rx="3" />
                <path d="M5 15V6a2 2 0 0 1 2-2h9" />
              </svg>
            )}
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

function KeysPanel({
  c,
  p,
  onSecret,
  bare,
  mode = "both",
  onNew,
}: {
  c: CompanyT;
  p: Platform;
  bare?: boolean;
  mode?: "both" | "create" | "list";
  onNew?: () => void;
  onSecret: (s: { secret: string; label: string }) => void;
}) {
  const ks = keysOf(p, c.id);
  const [label, setLabel] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPrev, setLogoPrev] = useState("");
  const [logoErr, setLogoErr] = useState<string | null>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const [sureId, setSureId] = useState<string | null>(null);
  const [show, setShow] = useState<"all" | "active" | "revoked">("all");
  const nActive = ks.filter((k) => !k.revokedAt).length;
  // Active keys first (the ones in use), revoked ones after; each group keeps its order.
  const shown = ks.filter((k) => (show === "all" ? true : show === "active" ? !k.revokedAt : !!k.revokedAt)).sort((a, b) => Number(!!a.revokedAt) - Number(!!b.revokedAt));

  return (
    <section className={bare ? undefined : "glass panel"} aria-label="API keys">
      {!bare && (
        <>
          <h2 className="text-lg font-semibold">API keys</h2>
          <p className="mt-1 text-sm text-muted">
            Con una key tu app le habla a Maker. Se muestra completa solo al crearla.
          </p>
        </>
      )}
      {mode === "list" && onNew && (
        <button type="button" className="cbtn cbtn--primary glass-pill w-full justify-center" onClick={onNew}>
          + Nueva app
        </button>
      )}
      {mode !== "list" && (
      <form
        className="mt-4 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!label.trim()) return;
          const file = logoFile;
          void createKey(c.id, label, "company").then((r) => {
            if (!r) return;
            if (file) void saveCompanyLogo(appLogoId(c.id, r.key.id), file);
            onSecret({ secret: r.secret, label: r.key.label });
            setLabel("");
            setLogoFile(null);
            setLogoPrev("");
          });
        }}
      >
        <input
          ref={logoRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          aria-label="Logo de la app (opcional)"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const url = URL.createObjectURL(f);
            const im = new Image();
            im.onload = () => {
              setLogoFile(f);
              setLogoPrev(url);
              setLogoErr(null);
            };
            im.onerror = () => {
              URL.revokeObjectURL(url);
              setLogoErr("Usa una imagen PNG, JPG, WebP o SVG de menos de 4 MB.");
            };
            if (f.size > MAX_LOGO_BYTES) return setLogoErr("Usa una imagen PNG, JPG, WebP o SVG de menos de 4 MB.");
            im.src = url;
          }}
        />
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="grid shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed"
            style={{ width: 56, height: 56, borderColor: "var(--glass-border)", background: "var(--glass-solid)" }}
            onClick={() => logoRef.current?.click()}
            aria-label={logoPrev ? "Cambiar el logo de la app" : "Subir el logo de la app"}
          >
            {logoPrev ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoPrev} alt="" width={44} height={44} style={{ objectFit: "contain", maxWidth: 44, maxHeight: 44 }} />
            ) : (
              <span aria-hidden style={{ fontSize: 22, lineHeight: 1 }}>+</span>
            )}
          </button>
          <div className="min-w-0 text-sm">
            <p className="font-medium">Logo <span className="text-muted font-normal">(opcional)</span></p>
            <p className="text-muted">Se ve en la oficina de esta app.</p>
            {logoPrev && (
              <button type="button" className="mt-0.5 underline text-muted" onClick={() => (setLogoFile(null), setLogoPrev(""))}>
                Quitar
              </button>
            )}
          </div>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="newapp-name">
          Nombre de la app
          <input
            id="newapp-name"
            placeholder="Ej. Producción"
            className="input !py-2.5"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
        <button
          className="cbtn cbtn--primary glass-pill w-full justify-center"
          type="submit"
          disabled={!label.trim()}
        >
          Crear app
        </button>
      </form>
      )}
      {mode !== "list" && logoErr && (
        <p role="alert" className="mt-2 text-sm" style={{ color: "var(--danger, #e5484d)" }}>
          {logoErr}
        </p>
      )}
      {mode !== "create" && ks.length > 0 && (
        <div className="kfilter" role="tablist" aria-label="Filtrar keys">
          {(
            [
              ["all", "Todas", ks.length],
              ["active", "Activas", nActive],
              ["revoked", "Revocadas", ks.length - nActive],
            ] as const
          ).map(([id, label, n]) => (
            <button key={id} type="button" role="tab" aria-selected={show === id} onClick={() => setShow(id)}>
              {label} <span>{n}</span>
            </button>
          ))}
        </div>
      )}
      {mode !== "create" && <div className="mt-2">
        {ks.length === 0 && <p className="py-6 text-center text-sm text-muted">Aún no tienes keys.</p>}
        {ks.length > 0 && shown.length === 0 && <p className="py-6 text-center text-sm text-muted">{show === "active" ? "No tienes keys activas." : "No tienes keys revocadas."}</p>}
        {shown.map((k) => (
          <KeyRow key={k.id} k={k} logoId={appLogoId(c.id, k.id)}>
              {k.revokedAt ? (
                <span className="pill" data-s="revoked">
                  Revocada
                </span>
              ) : (
                <DangerBtn className="dgr--icon" aria-label={`Revocar la key ${k.label}`} data-tip="Revocar" data-tip-pos="top" onClick={() => setSureId(k.id)} />
              )}
          </KeyRow>
        ))}
      </div>}
      {sureId && (
        <ConfirmDialog
          title={`¿Revocar la key «${ks.find((k) => k.id === sureId)?.label ?? ""}»?`}
          effects={["Todo lo que use esta key (tu app, tu sitio) dejará de poder hablar con Maker al instante.", "Las conversaciones ya guardadas no se borran."]}
          reversible="No se puede reactivar. Tendrías que crear una key nueva y ponerla de nuevo donde la usabas."
          confirmLabel="Revocar key"
          onCancel={() => setSureId(null)}
          onConfirm={() => (revokeKey(sureId, "company"), setSureId(null))}
        />
      )}
    </section>
  );
}

function Connection() {
  const [state, setState] = useState<"idle" | "testing" | "ok" | "fail">(
    "idle",
  );
  const [info, setInfo] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const base = apiBaseUrl();

  const test = async () => {
    abort.current?.abort();
    abort.current = new AbortController();
    setState("testing");
    const r = await testConnection(abort.current.signal);
    setState(r.ok ? "ok" : "fail");
    setInfo(
      r.ok
        ? `${r.ms} ms${r.simulated ? " · simulada, aún sin backend" : ""}`
        : "No hubo respuesta del servidor.",
    );
  };

  return (
    <section className="glass panel" aria-label="Conexión">
      <h2 className="text-lg font-semibold">Conecta tu app</h2>
      <p className="mt-1 text-sm text-muted">
        Haz la llamada desde tu servidor, nunca desde el navegador de tus
        usuarios. La key va en la cabecera.
      </p>
      <pre className="secret mt-4 overflow-x-auto rounded-2xl border border-line bg-[var(--glass-solid)] p-4 text-[12.5px] leading-relaxed">{`curl ${base}/chat/messages \\
  -H "Authorization: Bearer mk_live_…" \\
  -H "Content-Type: application/json" \\
  -d '{"message":"Hola"}'`}</pre>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="cbtn" onClick={test} disabled={state === "testing"}>
          {state === "testing" ? "Probando…" : "Probar conexión"}
        </button>
        <p
          role="status"
          className={`text-sm ${state === "fail" ? "text-danger" : "text-muted"}`}
        >
          {state === "ok" && `Conectado · ${info}`}
          {state === "fail" && info}
        </p>
      </div>
      {!apiIsLive() && (
        <p className="mt-3 text-[13px] text-subtle">
          La URL de arriba es de ejemplo hasta que se configure la del backend.
        </p>
      )}
    </section>
  );
}

/* BYOK */
function ProviderTab({ c, initial }: { c: CompanyT; initial?: Provider }) {
  const start = initial ?? c.byok?.provider ?? "openai";
  const [provider, setProvider] = useState<Provider>(start);
  const [model, setModel] = useState(
    c.byok && c.byok.provider === start
      ? c.byok.model
      : PROVIDERS[start].models[0],
  );
  const [secret, setSecret] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [askByok, setAskByok] = useState(false);

  const pick = (pr: Provider) => {
    setProvider(pr);
    setModel(PROVIDERS[pr].models[0]);
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (secret.trim().length < 20)
      return setErr(
        "Esa key parece incompleta. Cópiala completa desde tu proveedor.",
      );
    saveByok(c.id, { provider, model, secret });
    setSecret("");
    setErr("");
    setShow(false);
  };

  return (
    <section className="glass panel" aria-label="Proveedor de IA">
      <h2 className="text-lg font-semibold">Tu proveedor de IA</h2>
      <p className="mt-1 text-sm text-muted">
        Maker usa tu propia key para generar las respuestas, así que el consumo
        va a tu cuenta con el proveedor.
      </p>

      {c.byok && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-[var(--glass-solid)] px-4 py-3">
          <div>
            <p className="text-[15px] font-medium">
              {PROVIDERS[c.byok.provider].label} · {c.byok.model}
            </p>
            <p className="secret text-[13px] text-muted">
              ••••••••{c.byok.last4} · conectada {fmtDate(c.byok.updatedAt)}
            </p>
          </div>
          <DangerBtn className="!h-8" onClick={() => setAskByok(true)}>
            Quitar
          </DangerBtn>
        </div>
      )}

      <form onSubmit={submit} className="mt-5 grid gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Proveedor">
            {({ id }) => (
              <select
                id={id}
                className="input !py-2.5"
                value={provider}
                onChange={(e) => pick(e.target.value as Provider)}
              >
                {Object.entries(PROVIDERS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Modelo">
            {({ id }) => (
              <select
                id={id}
                className="input !py-2.5"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              >
                {PROVIDERS[provider].models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field
          label={c.byok ? "Reemplazar la key" : "Key del proveedor"}
          hint="Se guarda cifrada y no se vuelve a mostrar."
          error={err}
        >
          {({ id, describedBy }) => (
            <div className="relative">
              <input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={err ? true : undefined}
                type={show ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                className="input !py-2.5 !pr-20"
                placeholder="Pega tu key aquí"
                value={secret}
                onChange={(e) => {
                  setSecret(e.target.value);
                  setErr("");
                }}
              />
              <button
                type="button"
                aria-pressed={show}
                onClick={() => setShow((v) => !v)}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-muted hover:text-fg"
              >
                {show ? "Ocultar" : "Ver"}
              </button>
            </div>
          )}
        </Field>
        <div>
          <button
            className="cbtn cbtn--primary glass-pill"
            type="submit"
            disabled={!secret}
          >
            {c.byok ? "Actualizar" : "Conectar"}
          </button>
        </div>
      </form>
      {askByok && (
        <ConfirmDialog
          title={`¿Quitar tu conexión con ${c.byok ? PROVIDERS[c.byok.provider].label : "el proveedor"}?`}
          effects={["Maker deja de poder responder a tus clientes: usa tu propia IA y se queda sin ella.", "Borramos la key que guardaste. Las conversaciones ya hechas se conservan."]}
          reversible="Puedes volver a conectarla cuando quieras pegando una key de nuevo. Hasta entonces, tu asistente no contesta."
          confirmLabel="Quitar conexión"
          onCancel={() => setAskByok(false)}
          onConfirm={() => (removeByok(c.id), setAskByok(false))}
        />
      )}
    </section>
  );
}
