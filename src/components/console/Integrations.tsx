"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiBaseUrl, apiIsLive, testConnection } from "@/lib/api";
import { listSkills, skillsAreDemo, type Skill } from "@/lib/skills";
import { SOURCE_KINDS, type CompanyKnowledge } from "@/lib/knowledge";
import {
  activeKeys,
  createKey,
  keysOf,
  PROVIDERS,
  removeByok,
  revokeKey,
  saveByok,
  type Company as CompanyT,
  type ApiKey,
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
  FlowCanvas,
  FlowPanel,
  SheetFrame,
  StartCards,
  type FlowEdge,
  type FlowLayout,
  type FlowNode,
} from "./Flow";
import { SkillsTab } from "./Skills";
import { McpServersTab } from "./McpServers";
import { ApiKeysPanel } from "./ApiKeys";
import { keysFromBackend, listKeys } from "@/lib/keys";
import { getSkillSource, listMcpServers, type McpServer, type SkillSource } from "@/lib/mcp";
import { SkillSourcePicker } from "./SkillSource";
import { Field, fmtAgo, fmtDate } from "./ui";

/* Integrations: how the company's app, Musk, its AI provider, its brand
   knowledge, its rules and its skills connect, drawn as a flow. Replaces "Keys" and "Tu IA". */

type Go = (s: "conocimiento" | "reglas" | "logs") => void;
type Pane =
  | { kind: "keys" }
  | { kind: "ia"; provider?: Provider }
  | { kind: "code" }
  | { kind: "skills"; create?: boolean }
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

/** MCP server: a plug */
const IconMcp = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8zM12 17v4" />
  </svg>
);
const IconGlobe = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    aria-hidden
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </svg>
);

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
  const close = useCallback(() => setPane(null), []);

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
  const skillsOn = skills.filter((s) => s.enabled).length;
  const mcpTools = skills.filter((s) => s.mcp).length;
  // Skills always show: on MCP they are the tools read from the servers. The MCP node only on MCP.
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
            at: Date.now(),
          }
        : { state: "fail", info: "No hubo respuesta del servidor." },
    );
  };
  const testing = test.state === "testing";

  const layout = (narrow: boolean): FlowLayout => {
    const appNodes: FlowNode[] = (
      keys.length ? keys.slice(0, narrow ? 1 : 3) : [null]
    ).map((k, i) => ({
      id: `app${i}`,
      x: 0,
      y: 0,
      title: k ? "Tu app" : "Tu app",
      sub: k
        ? narrow && keys.length > 1
          ? `${k.label} y ${keys.length - 1} más`
          : k.label
        : "Crea una key",
      icon: k ? <IconCode /> : <IconPlus />,
      tone: TONE.app,
      ghost: !k,
      state: k
        ? test.state === "ok"
          ? "live"
          : test.state === "fail"
            ? "warn"
            : undefined
        : undefined,
      onClick: () => setPane({ kind: "keys" }),
      label: k ? `Keys de tu app: ${k.label}` : "Crear una key para tu app",
    }));
    const musk: FlowNode = {
      id: "musk",
      x: 0,
      y: 0,
      title: "Musk",
      sub: testing
        ? "Probando…"
        : keys.length && ai
          ? "En vivo"
          : "Esperando conexiones",
      icon: <BotAvatar size={36} />,
      tone: TONE.musk,
      dark: true,
      state: testing ? "busy" : keys.length && ai ? "live" : "warn",
      onClick: runTest,
      label: "Probar la conexión con Musk",
    };
    const aiNode: FlowNode = {
      id: "ai",
      x: 0,
      y: 0,
      title: ai ? PROVIDERS[ai.provider].label : "Tu IA",
      sub: ai ? ai.model : "Conecta tu proveedor",
      icon: ai ? <IconBrain size={24} /> : <IconPlus />,
      tone: ai ? AI_TONE[ai.provider] : "#f59e0b",
      ghost: !ai,
      state: ai ? "live" : undefined,
      onClick: () => setPane({ kind: "ia" }),
      label: ai
        ? `Proveedor de IA: ${PROVIDERS[ai.provider].label}`
        : "Conectar tu proveedor de IA",
    };
    const know: FlowNode = {
      id: "know",
      x: 0,
      y: 0,
      title: "Conocimiento",
      sub: !kn.enabled
        ? kn.requestedAt
          ? "Beta pedida"
          : "Beta"
        : kn.sources.length
          ? `${kn.sources.length} ${kn.sources.length === 1 ? "fuente" : "fuentes"}`
          : "Sin fuentes",
      icon: <IconSparkle size={22} />,
      tone: TONE.know,
      ghost: !kn.enabled || !kn.sources.length,
      badge: "Beta",
      state: kn.learning ? "busy" : kn.profile ? "live" : undefined,
      onClick: () => go("conocimiento"),
      label: "Conocimiento de marca",
    };
    const rules: FlowNode = {
      id: "rules",
      x: 0,
      y: 0,
      title: "Reglas",
      sub: rulesOn
        ? `${rulesOn} ${rulesOn === 1 ? "activa" : "activas"}`
        : "Sin reglas",
      icon: <IconRules size={22} />,
      tone: TONE.rules,
      ghost: !rulesOn,
      onClick: () => go("reglas"),
      label: "Reglas y límites",
    };
    const skillsNode: FlowNode = {
      id: "skills",
      x: 0,
      y: 0,
      title: "Skills",
      sub: skillsOn
        ? `${skillsOn} ${skillsOn === 1 ? "activa" : "activas"}${skillsAreDemo() ? " · ejemplo" : ""}`
        : "Dale acciones a Musk",
      icon: skills.length ? <IconSkill /> : <IconPlus />,
      tone: TONE.skills,
      ghost: !skillsOn,
      state: skillsOn ? "live" : undefined,
      onClick: () => setPane({ kind: "skills" }),
      label: "Skills: lo que Musk puede hacer en tu app",
    };
    const mcpNode: FlowNode = {
      id: "mcp",
      x: 0,
      y: 0,
      title: "Servidores MCP",
      sub: mcpServers.length
        ? `${mcpServers.length} ${mcpServers.length === 1 ? "servidor" : "servidores"} · ${mcpTools} ${mcpTools === 1 ? "herramienta" : "herramientas"}`
        : "Trae las herramientas de tu app",
      icon: mcpServers.length ? <IconMcp /> : <IconPlus />,
      tone: TONE.mcp,
      ghost: !mcpServers.length,
      state: mcpServers.length ? "live" : undefined,
      onClick: () => setPane({ kind: "mcp" }),
      label: "Servidores MCP: herramientas de tu app leídas desde una dirección",
    };
    const edges: FlowEdge[] = [
      {
        from: "musk",
        to: "mcp",
        color: TONE.mcp,
        dashed: mcpNode.ghost,
        onEdit: () => setPane({ kind: "mcp" }),
        editLabel: "Servidores MCP",
      },
      {
        from: "musk",
        to: "skills",
        color: TONE.skills,
        dashed: skillsNode.ghost,
        onEdit: () => setPane({ kind: "skills" }),
        editLabel: "Editar skills",
      },
    ].filter((e) => e.to !== "mcp" || showMcp) as FlowEdge[];
    edges.push(
      ...appNodes.map((n) => ({
        from: n.id,
        to: "musk",
        color: TONE.app,
        active: testing,
        dashed: n.ghost,
        onEdit: () => setPane({ kind: "code" }),
        editLabel: "Cómo llama tu app a Musk",
      })),
      {
        from: "musk",
        to: "ai",
        color: ai ? AI_TONE[ai.provider] : "#f59e0b",
        active: testing && !!ai,
        dashed: !ai,
        onEdit: () => setPane({ kind: "ia" }),
        editLabel: "Cambiar proveedor o modelo",
      },
      {
        from: "know",
        to: "musk",
        color: TONE.know,
        active: kn.learning,
        dashed: know.ghost,
        onEdit: () => go("conocimiento"),
        editLabel: "Fuentes de conocimiento",
      },
      {
        from: "rules",
        to: "musk",
        color: TONE.rules,
        dashed: rules.ghost,
        onEdit: () => go("reglas"),
        editLabel: "Editar reglas",
      },
    );
    // On the API there is no MCP node: those companies make their skills by hand.
    const toolNodes = [skillsNode, ...(showMcp ? [mcpNode] : [])];
    if (narrow) {
      // phone: knowledge and rules on top, Musk in the middle, your app and your AI below
      const W = 156;
      know.x = 0;
      know.y = 0;
      rules.x = 192;
      rules.y = 0;
      musk.x = 96;
      musk.y = 210;
      appNodes[0].x = 0;
      appNodes[0].y = 420;
      aiNode.x = 192;
      aiNode.y = 420;
      skillsNode.x = 0;
      skillsNode.y = 600;
      mcpNode.x = 192;
      mcpNode.y = 600;
      for (const n of [know, rules, musk, appNodes[0], aiNode, ...toolNodes])
        n.w = n.id === "musk" ? 168 : W;
      musk.w = 156;
      musk.x = 96;
      return {
        width: 348,
        height: 748,
        nodes: [know, rules, musk, appNodes[0], aiNode, ...toolNodes],
        edges,
      };
    }
    const H = 148;
    const gap = 24;
    const total = appNodes.length * H + (appNodes.length - 1) * gap;
    const top = 196 + H / 2 - total / 2;
    appNodes.forEach((n, i) => {
      n.x = 0;
      n.y = top + i * (H + gap);
    });
    musk.x = 340;
    musk.y = 196;
    aiNode.x = 680;
    aiNode.y = 0;
    skillsNode.x = 680;
    skillsNode.y = 196;
    mcpNode.x = 680;
    mcpNode.y = 392;
    know.x = 340;
    know.y = 0;
    rules.x = 340;
    rules.y = 392;
    return {
      width: 848,
      height: 540,
      nodes: [...appNodes, musk, aiNode, ...toolNodes, know, rules],
      edges,
    };
  };

  const done = { keys: keys.length > 0, ai: !!ai, test: test.state === "ok" };
  const allDone = done.keys && done.ai;

  return (
    <div className="grid gap-5">
      <StartCards
        musk={
          <Character
            state={testing ? "thinking" : "idle"}
            mood={allDone ? "happy" : "neutral"}
            size={92}
            interactive={false}
            label="Musk"
          />
        }
        cards={[
          {
            id: "keys",
            icon: <IconKey size={22} />,
            tone: TONE.app,
            title: done.keys ? "Tus keys" : "Crea una key para tu app",
            meta: done.keys
              ? `${keys.length} ${keys.length === 1 ? "activa" : "activas"}`
              : "Paso 1",
            done: done.keys,
            onClick: () => setPane({ kind: "keys" }),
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
        ]}
      />

      <div className="flowwrap">
        <FlowCanvas
          label="Cómo se conecta tu asistente"
          layout={layout}
          run={{
            label: testing ? "Probando…" : "Probar conexión",
            onClick: runTest,
            busy: testing,
          }}
          status={
            test.state === "ok"
              ? `Conectado · ${test.info}${test.at ? ` · ${fmtAgo(test.at)}` : ""}`
              : test.state === "fail"
                ? test.info
                : !keys.length
                  ? "Empieza por crear una key para tu app."
                  : !ai
                    ? "Falta conectar tu proveedor de IA."
                    : "Toca una pieza para editarla, o el lápiz de una línea."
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
          title="Agrega o cambia"
          groups={[
            {
              id: "con",
              title: "Tu app",
              items: [
                {
                  id: "key",
                  title: "Nueva key",
                  sub: "Para producción, pruebas u otra app",
                  icon: <IconKey size={18} />,
                  tone: TONE.app,
                  onPick: () => setPane({ kind: "keys" }),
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
              items: [
                // On MCP the skills come from the servers: there is nothing to make by hand.
                ...(source === "mcp"
                  ? []
                  : [
                      {
                        id: "skill-new",
                        title: "Nueva skill",
                        sub: "Algo que tu app sabe hacer",
                        icon: <IconPlus size={18} />,
                        tone: TONE.skills,
                        onPick: () => setPane({ kind: "skills", create: true }),
                      },
                    ]),
                ...skills.map((s) => ({
                  id: s.id,
                  title: s.slug,
                  sub: s.description,
                  icon: <IconSkill size={18} />,
                  tone: TONE.skills,
                  tag: s.enabled ? "Activa" : "Apagada",
                  onPick: () => setPane({ kind: "skills" }),
                })),
              ],
            },
            {
              id: "mcp",
              title: "Servidores MCP",
              items: [
                {
                  id: "mcp-new",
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
                  onPick: () => setPane({ kind: "mcp" }),
                })),
              ],
            },
            {
              id: "ai",
              title: "Proveedor de IA",
              items: (Object.keys(PROVIDERS) as Provider[]).map((pv) => ({
                id: pv,
                title: PROVIDERS[pv].label,
                sub:
                  ai?.provider === pv
                    ? `Conectado · ${ai.model}`
                    : PROVIDERS[pv].models.join(", "),
                icon: <IconBrain size={18} />,
                tone: AI_TONE[pv],
                tag: ai?.provider === pv ? "En uso" : undefined,
                onPick: () => setPane({ kind: "ia", provider: pv }),
              })),
            },
            {
              id: "know",
              title: "Conocimiento",
              items: (
                Object.keys(SOURCE_KINDS) as (keyof typeof SOURCE_KINDS)[]
              ).map((k) => ({
                id: k,
                title: SOURCE_KINDS[k].label,
                sub: SOURCE_KINDS[k].hint,
                icon: k === "web" ? <IconGlobe /> : <IconSparkle size={18} />,
                tone: TONE.know,
                tag: "Beta",
                onPick: () => go("conocimiento"),
              })),
            },
            {
              id: "set",
              title: "Ajustes",
              items: [
                {
                  id: "rules",
                  title: "Reglas y límites",
                  sub: "Qué puede decir y cuánto puede usar",
                  icon: <IconRules size={18} />,
                  tone: TONE.rules,
                  onPick: () => go("reglas"),
                },
              ],
            },
          ].filter((g) => g.id !== "mcp" || showMcp)}
        />
      </div>

      {source !== null && <SkillSourcePicker value={source} onChange={setSource} />}

      {pane?.kind === "keys" && (
        <SheetFrame
          title="Keys de tu app"
          sub="Con una key tu app le habla a Musk. Se muestra completa solo al crearla."
          icon={<IconKey size={22} />}
          tone={TONE.app}
          onClose={close}
        >
          {keysFromBackend() ? (
            <ApiKeysPanel onSecret={(s) => (onSecret(s), close())} />
          ) : (
            <KeysPanel c={c} p={p} onSecret={(s) => (onSecret(s), close())} />
          )}
        </SheetFrame>
      )}
      {pane?.kind === "ia" && (
        <SheetFrame
          title="Tu proveedor de IA"
          sub="Musk usa tu propia key para generar las respuestas: el consumo va a tu cuenta con el proveedor."
          icon={<IconBrain size={22} />}
          tone={
            pane.provider
              ? AI_TONE[pane.provider]
              : ai
                ? AI_TONE[ai.provider]
                : "#f59e0b"
          }
          onClose={close}
        >
          <ProviderTab
            key={pane.provider ?? "current"}
            c={c}
            initial={pane.provider}
          />
        </SheetFrame>
      )}
      {pane?.kind === "skills" && (
        <SheetFrame
          title="Skills"
          sub="Lo que Musk puede hacer en tu app cuando alguien se lo pide en el chat."
          icon={<IconSkill />}
          tone={TONE.skills}
          onClose={close}
        >
          <SkillsTab startNew={pane.create} canCreate={source !== "mcp"} />
        </SheetFrame>
      )}
      {pane?.kind === "mcp" && (
        <SheetFrame
          title="Servidores MCP"
          sub="Musk lee las herramientas de tu servidor MCP y las convierte en skills."
          icon={<IconMcp />}
          tone={TONE.mcp}
          onClose={close}
        >
          <McpServersTab startNew={pane.create} onOpenSkills={() => setPane({ kind: "skills" })} />
        </SheetFrame>
      )}
      {pane?.kind === "code" && (
        <SheetFrame
          title="Conecta tu app"
          sub="Haz la llamada desde tu servidor, nunca desde el navegador de tus usuarios."
          icon={<IconCode />}
          tone={TONE.app}
          onClose={close}
        >
          <Connection />
        </SheetFrame>
      )}
    </div>
  );
}

/* Keys + how to connect */
function KeysPanel({
  c,
  p,
  onSecret,
}: {
  c: CompanyT;
  p: Platform;
  onSecret: (s: { secret: string; label: string }) => void;
}) {
  const ks = keysOf(p, c.id);
  const [label, setLabel] = useState("");
  const [sureId, setSureId] = useState<string | null>(null);

  return (
    <section className="glass panel" aria-label="API keys">
      <h2 className="text-lg font-semibold">API keys</h2>
      <p className="mt-1 text-sm text-muted">
        Con una key tu app le habla a Musk. Se muestra completa solo al crearla.
      </p>
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!label.trim()) return;
          void createKey(c.id, label, "company").then((r) => {
            if (!r) return;
            onSecret({ secret: r.secret, label: r.key.label });
            setLabel("");
          });
        }}
      >
        <input
          aria-label="Nombre de la nueva key"
          placeholder="Nombre, por ejemplo Producción"
          className="input !py-2.5 flex-1"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <button
          className="cbtn cbtn--primary glass-pill"
          type="submit"
          disabled={!label.trim()}
        >
          Crear key
        </button>
      </form>
      <div className="mt-3">
        {ks.length === 0 && (
          <p className="py-6 text-center text-sm text-muted">
            Aún no tienes keys.
          </p>
        )}
        {ks.map((k) => (
          <div
            key={k.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-3 first:border-0"
          >
            <div className="min-w-0">
              <p className="truncate text-[15px] font-medium">{k.label}</p>
              <p className="secret text-[13px] text-muted">
                {k.prefix}…{k.last4} ·{" "}
                {k.createdBy === "super" ? "emitida por Musk" : "creada por ti"}
              </p>
            </div>
            {k.revokedAt ? (
              <span className="pill" data-s="revoked">
                Revocada
              </span>
            ) : sureId === k.id ? (
              <span className="flex items-center gap-2 text-sm">
                ¿Revocar?
                <button
                  className="cbtn cbtn--danger !h-8"
                  onClick={() => (revokeKey(k.id, "company"), setSureId(null))}
                >
                  Sí
                </button>
                <button className="cbtn !h-8" onClick={() => setSureId(null)}>
                  No
                </button>
              </span>
            ) : (
              <button className="cbtn !h-8" onClick={() => setSureId(k.id)}>
                Revocar
              </button>
            )}
          </div>
        ))}
      </div>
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
        Musk usa tu propia key para generar las respuestas, así que el consumo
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
          <button
            className="cbtn cbtn--danger !h-8"
            onClick={() => removeByok(c.id)}
          >
            Quitar
          </button>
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
    </section>
  );
}
