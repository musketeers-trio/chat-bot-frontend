"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "@/lib/auth";
import { goToPanel, usePanelNav } from "@/lib/panel-nav";
import { needsAttention, useSupport } from "@/lib/support";
import { onCopilotOpen } from "@/lib/copilot";
import {
  activeKeys,
  companyByEmail,
  keysOf,
  REMOTE,
  resubmitCompany,
  saveProfile,
  usePlatform,
  type Company as CompanyT,
  type Platform,
} from "@/lib/platform";
import { Character } from "../character/Character";
import {
  IconBuilding,
  IconTeam,
  IconMail,
  IconPulse,
  IconChevron,
  IconGrid,
  IconRules,
  IconSparkle,
  IconX,
  IconShield,
  IconChat,
  IconBulb,
  IconCode,
} from "../icons";
import { CompanyKnowledge } from "./Knowledge";
import { Integrations } from "./Integrations";
import { McpNotice } from "./McpNotice";
import {
  knowledgeOf,
  useKnowledge,
  type CompanyKnowledge as CompanyKnowledgeState,
} from "@/lib/knowledge";
import { Tracking } from "./Tracking";
import { ChangePassword } from "./ChangePassword";
import { MuskFab } from "./MuskFab";
import { CompanySupport } from "./Support";
import { Logs } from "./Logs";
import { Office } from "./office/Office";
import { Team } from "./Team";
import { Dots } from "./Dots";
import { Dashboard } from "./Dashboard";
import { Embed } from "./Embed";
import { AppScope } from "./AppScope";
import { countRules, patchGroup, useGraph } from "@/lib/appgraph";
import { Avatars } from "./Avatars";
import { ChatApp } from "../chat/ChatApp";
import { RulesTab } from "./Rules";
import { Shell, type Experience } from "./Shell";
import { Field, fmtDate, SecretBanner, StatusPill } from "./ui";

type Section =
  | "chat"
  | "resumen"
  | "oficina"
  | "equipo"
  | "dots"
  | "avatares"
  | "sitio"
  | "keys"
  | "ia"
  | "reglas"
  | "perfil"
  | "logs"
  | "seguimiento"
  | "soporte"
  | "conocimiento";

const COMPANY_TOUR = [
  {
    title: "Bienvenido a tu panel",
    body: "Aquí conectas tu app con Maker y decides cómo se comporta tu asistente. Te lo muestro en 30 segundos.",
  },
  {
    target: ['[data-tour="experiences"]'],
    title: "Cuatro áreas",
    body: "Inicio, Oficina, Conexión y Seguimiento. Un punto rojo te avisa si a un área le falta algo.",
  },
  {
    target: ['[data-tour="nav"]'],
    title: "Secciones",
    body: "Aquí están las secciones del área que tienes abierta.",
  },
  {
    target: ['[data-tour="connection"]'],
    title: "Estado de la conexión",
    body: "Tu app → Maker → tu IA. Cada punto en verde es una parte que ya funciona.",
  },
  {
    target: ['[data-tour="kpis"]'],
    title: "Tus números",
    body: "Keys activas, tu proveedor de IA y cuántas solicitudes por minuto puede hacer tu app.",
  },
  {
    target: ['[data-tour="steps"]'],
    title: "Siguientes pasos",
    body: "Lo que te falta para dejar tu asistente listo. Toca uno y te llevo.",
  },
  {
    target: ['[data-tour="copilot"]'],
    title: "Maker te acompaña",
    body: "Esta burbuja te dice qué te falta y te lleva directo. Cuando todo esté listo, te lleva a probar tu asistente en el área Chat.",
  },
  {
    target: ['[data-tour="help"]'],
    title: "¿Te perdiste?",
    body: "Toca aquí y te repito este recorrido cuando quieras.",
  },
];


export function Company() {
  const p = usePlatform();
  const session = useSession();
  const [section, setSection] = useState<Section>("resumen");
  const [ticket, setTicket] = useState<string | undefined>();
  const support = useSupport();
  usePanelNav(
    "/empresa",
    useCallback(({ s, f }: { s: string; f?: string }) => {
      const ok =
        s === "chat" ||
        s === "resumen" ||
        s === "oficina" ||
        s === "equipo" ||
        s === "dots" ||
        s === "avatares" ||
        s === "sitio" ||
        s === "keys" ||
        s === "ia" ||
        s === "reglas" ||
        s === "perfil" ||
        s === "logs" ||
        s === "seguimiento" ||
        s === "soporte" ||
        s === "conocimiento";
      setSection(ok ? (s as Section) : "resumen");
      setTicket(s === "soporte" ? f : undefined);
    }, []),
  );
  const open = useCallback((s: Section) => goToPanel({ s }), []);
  const kstore = useKnowledge(p?.companies);
  if (!p || !session) return null;
  const c = companyByEmail(p, session.email);

  if (!c) {
    return (
      <Shell title="Mi panel" subtitle={session.company || "Empresa"}>
        <section className="hero glass rise" aria-label="Tu empresa">
          <h2 className="text-2xl font-semibold tracking-tight">No encontramos los datos de tu empresa</h2>
          <p className="mt-1 text-sm text-muted">Recarga la página. Si sigue igual, cierra sesión y vuelve a entrar.</p>
        </section>
      </Shell>
    );
  }

  const live = c.status === "approved";
  const missingAi = live && !c.byok;
  const kn = knowledgeOf(kstore.st, c.id, kstore.now);
  return (
    <Shell
      title={
        !live
          ? c.name
          : section === "resumen"
            ? "Dashboard"
            : {
                chat: "Chat",
                oficina: "Tu oficina",
                equipo: "Equipo y permisos",
                dots: "Dots",
                avatares: "Avatares",
                sitio: "Maker en tu sitio web",
                keys: "Integraciones",
                ia: "Integraciones",
                reglas: "Reglas y límites",
                perfil: "Perfil de la empresa",
                logs: "Logs",
                seguimiento: "Clientes",
                soporte: "Soporte",
                conocimiento: "Contexto de marca",
              }[section]
      }
      subtitle="Mi panel"
      hideTitle={live && section === "resumen"}
      tour={
        live
          ? { id: `empresa.${session.email}`, steps: COMPANY_TOUR }
          : undefined
      }
      active={section === "ia" ? "keys" : section}
      experiences={live ? EXPERIENCES : undefined}
      onNav={open}
      nav={
        live
          ? [
              {
                id: "chat",
                label: "Chat",
                bare: true,
                icon: <IconSparkle size={19} />,
                tip: "Habla con Maker",
              },
              {
                id: "resumen",
                label: "Dashboard",
                group: "General",
                icon: <IconGrid size={19} />,
                tip: "Estado de tu asistente y siguientes pasos",
              },
              {
                id: "oficina",
                label: "Oficina",
                bare: true,
                icon: <IconTeam size={19} />,
                tip: "Contrata asistentes, dile a cada uno qué hace y cómo se ve",
              },
              {
                id: "equipo",
                label: "Equipo",
                group: "Mi empresa",
                icon: <IconShield size={19} />,
                tip: "Tus empleados y agentes, y qué puede hacer cada uno",
              },
              {
                id: "dots",
                label: "Dots",
                group: "General",
                icon: <IconChat size={19} />,
                tip: "Ayudantes que pones dentro de tus plataformas",
              },
              {
                id: "avatares",
                label: "Avatares",
                group: "General",
                icon: <IconBulb size={19} />,
                tip: "Prototipos de tu marca y sus emociones",
              },
              {
                id: "sitio",
                label: "Tu sitio web",
                group: "General",
                icon: <IconCode size={19} />,
                tip: "Pon el chat de Maker en tu página web",
              },
              {
                id: "keys",
                label: "Integraciones",
                bare: true,
                icon: <IconFlow />,
                badge: missingAi
                  ? "!"
                  : activeKeys(keysOf(p, c.id)).length || undefined,
                hot: missingAi,
                badgeTip: missingAi ? "Falta conectar tu IA: sin ella Maker no puede responder a tus clientes" : undefined,
                tip: missingAi ? "Falta conectar tu IA: sin ella Maker no puede responder a tus clientes" : "Tu app, tu IA y lo que alimenta a Maker, conectados",
              },
              {
                id: "reglas",
                label: "Reglas",
                bare: true,
                icon: <IconRules size={19} />,
                tip: "Qué puede decir tu asistente y tus límites de uso",
              },
              {
                id: "logs",
                label: "Logs",
                icon: <IconPulse size={19} />,
                tip: "Lo que pasó en tu cuenta y cada llamada que hizo tu app",
              },
              ...(REMOTE
                ? [
                    {
                      id: "seguimiento" as const,
                      label: "Clientes",
                      icon: <IconChat size={19} />,
                      tip: "Qué le pasa a cada cliente: lo que escribe y sus problemas de conexión",
                    },
                  ]
                : []),
              {
                id: "soporte",
                label: "Soporte",
                group: "Ayuda",
                icon: <IconMail size={19} />,
                badge: needsAttention(support.tickets, "company") || undefined,
                hot: needsAttention(support.tickets, "company") > 0,
                tip: "Escribe al equipo de Maker si necesitas ayuda",
              },
              {
                id: "perfil",
                label: "Perfil",
                group: "Mi empresa",
                icon: <IconBuilding size={19} />,
                tip: "El nombre y el sitio web de tu empresa",
              },
              {
                id: "conocimiento",
                label: "Contexto",
                bare: true,
                icon: <IconSparkle size={19} />,
                badge: "Beta",
                tip: kn.enabled
                  ? "Enséñale a Maker tu marca: sitio, CRM y documentos"
                  : "Beta: conoce qué es y pide acceso",
              },
            ]
          : undefined
      }
    >
      {live && process.env.NEXT_PUBLIC_API_URL && <McpNotice className="mb-5" onReview={() => open("keys")} />}
      {live ? (
        <Approved
          c={c}
          p={p}
          section={section}
          go={open}
          ticket={ticket}
          kn={kn}
        />
      ) : (
        <NotApproved c={c} />
      )}
      {live && <CompanyMusk c={c} p={p} go={open} />}
    </Shell>
  );
}

/** Integrations: three linked nodes */
const IconFlow = ({ size = 19 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <rect x="3" y="4" width="6" height="6" rx="2" />
    <rect x="15" y="4" width="6" height="6" rx="2" />
    <rect x="9" y="15" width="6" height="6" rx="2" />
    <path d="M9 7h6M6 10v2a3 3 0 0 0 3 3M18 10v2a3 3 0 0 1-3 3" />
  </svg>
);

/**
 * The panel by job, not by feature: four areas instead of ten sections side by side.
 * Order = home first, then talk to Maker → build the assistant → connect it → follow it.
 */
const EXPERIENCES: Experience<Section>[] = [
  {
    id: "inicio",
    label: "Inicio",
    icon: <IconGrid size={20} />,
    sections: ["resumen", "avatares", "dots", "sitio", "perfil", "equipo"],
    tip: "Cómo va tu empresa, cómo se ve tu asistente y dónde aparece",
  },
  {
    id: "chat",
    label: "Chat",
    icon: <IconSparkle size={20} />,
    sections: ["chat"],
    tip: "Habla con Maker sin salir de tu panel",
  },
  {
    id: "asistentes",
    label: "Oficina",
    icon: <IconTeam size={20} />,
    sections: ["oficina"],
    tip: "Contrata asistentes y dile a cada uno qué hace",
  },
  {
    id: "conexion",
    label: "Conexión",
    icon: <IconFlow size={20} />,
    sections: ["keys", "reglas", "conocimiento"],
    tip: "Tu app, tu IA, las reglas y lo que sabe de tu marca",
  },
  {
    id: "seguimiento",
    label: "Seguimiento",
    icon: <IconPulse size={20} />,
    sections: ["logs", ...(REMOTE ? (["seguimiento"] as Section[]) : []), "soporte"],
    tip: "Qué pasó en tu cuenta y ayuda del equipo",
  },
];

/* ---------- not live yet ---------- */

function NotApproved({ c }: { c: CompanyT }) {
  const copy = {
    pending: {
      title: "Estamos revisando tu empresa",
      body: "Cuando el equipo de Maker la apruebe podrás crear tus keys, conectar tu proveedor de IA y abrir el chat. Esta pantalla se actualiza sola.",
    },
    rejected: {
      title: "No pudimos aprobar tu solicitud",
      body: "Revisa el motivo, corrige lo que haga falta y vuelve a pedir la revisión.",
    },
    suspended: {
      title: "Tu cuenta está suspendida",
      body: "Tus keys dejaron de funcionar mientras dure la suspensión. Escríbele al equipo de Maker para resolverlo.",
    },
    approved: { title: "", body: "" },
  }[c.status];

  return (
    <section className="hero glass rise" aria-label="Estado de tu empresa">
      <div className="hero__orb" aria-hidden>
        <Character
          state={c.status === "pending" ? "thinking" : "idle"}
          mood="neutral"
          size={132}
          interactive={false}
        />
      </div>
      <div className="hero__body">
        <StatusPill status={c.status} />
        <h2 className="hero__title mt-3">{copy.title}</h2>
        <p className="mt-2 max-w-xl text-[15px] text-muted">{copy.body}</p>
        {c.reason && (
          <p className="mt-4 max-w-xl rounded-2xl border border-line bg-[var(--glass-solid)] px-4 py-3 text-[15px]">
            <span className="text-subtle">Motivo: </span>
            {c.reason}
          </p>
        )}
        {c.status === "pending" && (
          <ol className="stepper mt-6" aria-label="Avance de la revisión">
            <li data-s="done">
              <i />
              <span>Solicitud enviada</span>
              <small>{fmtDate(c.createdAt)}</small>
            </li>
            <li data-s="active">
              <i />
              <span>Revisión de Maker</span>
              <small>En curso</small>
            </li>
            <li>
              <i />
              <span>Consola activa</span>
              <small>Pendiente</small>
            </li>
          </ol>
        )}
        {c.status === "rejected" && (
          <button
            className="cbtn cbtn--primary glass-pill mt-6"
            onClick={() => resubmitCompany(c.id)}
          >
            Pedir revisión otra vez
          </button>
        )}
      </div>
    </section>
  );
}

/* ---------- Maker's floating guide: what is missing, and a way into the chat ---------- */

function CompanyMusk({
  c,
  p,
  go,
}: {
  c: CompanyT;
  p: Platform;
  go: (s: Section) => void;
}) {
  const [open, setOpen] = useState(false);
  // "Pregúntale a Maker" (sidebar, ⌘K) opens this guide
  useEffect(() => onCopilotOpen(() => setOpen(true)), []);
  const hasKey = activeKeys(keysOf(p, c.id)).length > 0;
  const hasAi = !!c.byok;
  const todo: { id: Section; title: string; sub: string }[] = [];
  if (!hasKey)
    todo.push({
      id: "keys",
      title: "Crea tu primera key",
      sub: "Es lo que conecta tu app con Maker",
    });
  if (!hasAi)
    todo.push({
      id: "ia",
      title: "Conecta tu proveedor de IA",
      sub: "Maker usa tu propia key, sin intermediarios",
    });
  const ready = todo.length === 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (typeof document === "undefined") return null;
  if (!open) {
    return (
      <MuskFab
        badge={todo.length}
        nudge={
          ready
            ? "Tu asistente está en vivo. ¿Lo probamos en el chat?"
            : todo.length === 1
              ? "Te falta 1 paso para salir en vivo. Te llevo."
              : "Te faltan 2 pasos para salir en vivo. Te llevo."
        }
        nudgeKey={`empresa.${c.id}.${todo.length}`}
        tip={
          ready
            ? "Maker · ir al chat"
            : `Maker · te faltan ${todo.length} ${todo.length === 1 ? "paso" : "pasos"}`
        }
        mood={ready ? "happy" : "neutral"}
        onOpen={() => setOpen(true)}
      />
    );
  }
  return createPortal(
    <section
      className="cpwin cpwin--guide glass"
      role="dialog"
      aria-label="Maker te guía"
    >
      <header className="cpwin__head">
        <div className="cpwin__orb" aria-hidden>
          <Character
            state="idle"
            mood={ready ? "happy" : "neutral"}
            size={44}
            interactive={false}
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-subtle">Maker · tu guía</p>
          <p className="cpwin__title">
            {ready
              ? "Todo listo. Tu asistente está en vivo."
              : todo.length === 1
                ? "Te falta 1 paso para salir en vivo."
                : "Te faltan 2 pasos para salir en vivo."}
          </p>
        </div>
        <button
          type="button"
          className="cpwin__x"
          aria-label="Cerrar"
          data-tip="Cerrar"
          data-tip-pos="bottom"
          data-tip-align="end"
          onClick={() => setOpen(false)}
        >
          <IconX size={16} />
        </button>
      </header>
      <div className="grid gap-2">
        {todo.map((t) => (
          <button
            key={t.id}
            className="todo__item"
            onClick={() => {
              go(t.id);
              setOpen(false);
            }}
          >
            <span className="todo__t">
              <b>{t.title}</b>
              <small>{t.sub}</small>
            </span>
            <IconChevron size={16} />
          </button>
        ))}
      </div>
      <button
        type="button"
        className="cbtn cbtn--primary glass-pill justify-center"
        onClick={() => {
          setOpen(false);
          goToPanel({ s: "chat" });
        }}
      >
        Hablar con Maker
      </button>
    </section>,
    document.body,
  );
}

/* ---------- live ---------- */

function Approved({
  c,
  p,
  section,
  go,
  ticket,
  kn,
}: {
  c: CompanyT;
  p: Platform;
  section: Section;
  go: (s: Section) => void;
  ticket: string | undefined;
  kn: CompanyKnowledgeState;
}) {
  const [secret, setSecret] = useState<{
    secret: string;
    label: string;
  } | null>(null);
  const hasKey = activeKeys(keysOf(p, c.id)).length > 0;
  const hasAi = !!c.byok;
  const hasRules =
    c.rules.onlyMyBusiness ||
    c.rules.noPrices ||
    c.rules.handoff ||
    c.rules.hidePersonalData ||
    !!c.rules.extra;
  const graph = useGraph(c.id);
  const apps = activeKeys(keysOf(p, c.id)).map((k) => ({ id: k.id, label: k.label }));
  const scopeFacts = { ai: c.byok ? c.byok.provider : null, know: kn.enabled && kn.sources.length > 0, rules: hasRules, skills: false };
  const rulesOf = (id: string) => graph[id]?.rulesSet ?? c.rules;
  const sourcesOf = (id: string) => graph[id]?.sources ?? kn.sources.map((x) => x.id);
  const steps: {
    id: string;
    title: string;
    sub: string;
    tag: string;
    color: string;
    to: Section;
  }[] = [];
  if (!hasKey)
    steps.push({
      id: "k",
      title: "Crea tu primera key",
      sub: "Es lo que conecta tu app con Maker",
      tag: "Paso 1",
      color: "#6366f1",
      to: "keys",
    });
  if (!hasAi)
    steps.push({
      id: "i",
      title: "Conecta tu proveedor de IA",
      sub: "Maker usa tu propia key, sin intermediarios",
      tag: hasKey ? "Paso 2" : "Pendiente",
      color: "#f59e0b",
      to: "ia",
    });
  if (!hasRules)
    steps.push({
      id: "r",
      title: "Define tus reglas",
      sub: "Qué puede y qué no puede decir tu asistente",
      tag: "Recomendado",
      color: "#10b981",
      to: "reglas",
    });
  if (hasKey && hasAi)
    steps.push({
      id: "t",
      title: "Prueba la conexión",
      sub: "Confirma que tu servidor llega a Maker",
      tag: "Listo",
      color: "#10b981",
      to: "keys",
    });

  return (
    <>
      {secret && (
        <SecretBanner
          secret={secret.secret}
          label={secret.label}
          onDone={() => setSecret(null)}
        />
      )}

      {section === "conocimiento" && (
        <div className="wspage" data-scope>
          <AppScope
            companyId={c.id}
            apps={apps}
            piece="know"
            facts={scopeFacts}
            flat
            onCreate={() => go("keys")}
            summary={(id) => (kn.sources.length ? `Usa ${sourcesOf(id).length} de ${kn.sources.length} ${kn.sources.length === 1 ? "fuente" : "fuentes"}` : "Aún no hay fuentes de contexto")}
            extra={(id) =>
              kn.sources.length > 0 && (
                <div className="appscope__srcs" role="group" aria-label="Fuentes que usa esta app">
                  <span>Fuentes</span>
                  {kn.sources.map((x) => {
                    const on = sourcesOf(id).includes(x.id);
                    return (
                      <button
                        key={x.id}
                        type="button"
                        className="appscope__chip"
                        aria-pressed={on}
                        onClick={() => patchGroup(c.id, id, { sources: on ? sourcesOf(id).filter((z) => z !== x.id) : [...sourcesOf(id), x.id] })}
                      >
                        {x.label.length > 22 ? `${x.label.slice(0, 21)}…` : x.label}
                      </button>
                    );
                  })}
                </div>
              )
            }
          >
            {() => <CompanyKnowledge c={c} />}
          </AppScope>
        </div>
      )}
      {section === "resumen" && <Dashboard c={c} p={p} kn={kn} go={go} />}

      {section === "chat" && (
        <div className="chatwork">
          <ChatApp embedded />
        </div>
      )}

      {section === "oficina" && (
        <Office companyId={c.id} companyName={c.name} actor={c.adminEmail} apps={[...apps].reverse().map((a) => ({ id: a.id, name: a.label }))} />
      )}
      {section === "equipo" && <Team company={c} canOpenOffice />}
      {section === "dots" && <Dots company={c} canOpenAvatars />}
      {section === "avatares" && <Avatars companyId={c.id} canOpenDots />}
      {section === "sitio" && <Embed companyId={c.id} hasKey={hasKey} hasAi={hasAi} />}
      {(section === "keys" || section === "ia") && (
        <Integrations
          key={section}
          c={c}
          p={p}
          kn={kn}
          go={go}
          focus={section}
          onSecret={setSecret}
        />
      )}
      {section === "reglas" && (
        <div className="wspage">
          <AppScope
            companyId={c.id}
            apps={apps}
            piece="rules"
            facts={scopeFacts}
            onCreate={() => go("keys")}
            summary={(id) => {
              const n = countRules(rulesOf(id));
              return n ? `${n} ${n === 1 ? "regla activa" : "reglas activas"}` : "Sin reglas propias";
            }}
          >
            {(id) => (
              <RulesTab
                key={id}
                c={c}
                app={{ label: apps.find((x) => x.id === id)?.label ?? "", rules: rulesOf(id), onSave: (r) => patchGroup(c.id, id, { rulesSet: r }) }}
              />
            )}
          </AppScope>
        </div>
      )}
      {section === "perfil" && <ProfileTab c={c} />}
      {section === "logs" && <Logs p={p} role="company" />}
      {section === "seguimiento" && REMOTE && <Tracking />}
      {section === "seguimiento" && !REMOTE && (
        <section className="glass panel grid justify-items-start gap-3 text-left" aria-label="Seguimiento de clientes">
          <h2 className="text-lg font-semibold">Seguimiento de clientes</h2>
          <p className="max-w-[56ch] text-sm leading-relaxed text-muted">
            Aquí verás qué escribe cada cliente de tu app y dónde tuvo problemas de conexión. Se activa cuando tu app está conectada a Maker; mientras tanto no hay actividad que mostrar.
          </p>
        </section>
      )}
      {section === "soporte" && (
        <CompanySupport key={ticket ?? "all"} initialId={ticket} />
      )}
    </>
  );
}

/* Rules + limits */
const DOMAIN_RE =
  /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
/** "https://www.Acme.com/ruta" -> "www.acme.com" */
const cleanDomain = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "");

function ProfileTab({ c }: { c: CompanyT }) {
  const [name, setName] = useState(c.name);
  const [domain, setDomain] = useState(c.domain);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const nameT = name.replace(/\s+/g, " ").trim();
  const domainT = cleanDomain(domain);
  const nameErr =
    nameT.length < 2
      ? "Escribe el nombre de tu empresa."
      : nameT.length > 60
        ? "Máximo 60 caracteres."
        : "";
  const domainErr = !DOMAIN_RE.test(domainT)
    ? "Escribe el sitio web, por ejemplo acme.com."
    : "";
  const changed = nameT !== c.name || domainT !== c.domain;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="glass panel" aria-label="Datos de la empresa">
        <h2 className="text-lg font-semibold">Datos de la empresa</h2>
        <p className="mt-1 text-sm text-muted">
          Tu cuenta sigue activa mientras los editas. Cada cambio queda en el
          historial de actividad.
        </p>
        <form
          className="mt-4 grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (nameErr || domainErr || !changed || busy) return;
            setBusy(true);
            void saveProfile(c.id, { name: nameT, domain: domainT }).then(
              (ok) => {
                setSaved(ok);
                setBusy(false);
                if (ok) {
                  setName(nameT);
                  setDomain(domainT);
                }
              },
            );
          }}
        >
          <Field
            label="Nombre de la empresa"
            error={name !== c.name ? nameErr : ""}
          >
            {({ id, describedBy }) => (
              <input
                id={id}
                aria-describedby={describedBy}
                className="input !py-2.5"
                maxLength={80}
                value={name}
                onChange={(e) => (setName(e.target.value), setSaved(false))}
                autoComplete="organization"
              />
            )}
          </Field>
          <Field
            label="Sitio web"
            hint="Sin https://. Lo usamos para verificar que la empresa es real."
            error={domain !== c.domain ? domainErr : ""}
          >
            {({ id, describedBy }) => (
              <input
                id={id}
                aria-describedby={describedBy}
                className="input !py-2.5"
                inputMode="url"
                value={domain}
                onChange={(e) => (setDomain(e.target.value), setSaved(false))}
                autoCapitalize="none"
                spellCheck={false}
              />
            )}
          </Field>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="cbtn cbtn--primary glass-pill"
              disabled={!!nameErr || !!domainErr || !changed || busy}
            >
              {busy ? "Guardando…" : "Guardar cambios"}
            </button>
            <span role="status" className="text-sm text-muted">
              {saved && !changed && "Guardado"}
            </span>
          </div>
        </form>
      </section>

      <section
        className="glass panel self-start"
        aria-label="Acceso a la cuenta"
      >
        <h2 className="text-lg font-semibold">Acceso</h2>
        <p className="mt-1 text-sm text-muted">
          Con este correo inicias sesión, por eso no se edita aquí. Si necesitas
          cambiarlo, escríbele al equipo de Maker.
        </p>
        <div className="mt-4 grid gap-3">
          <div className="rounded-2xl border border-line px-4 py-3">
            <p className="text-xs text-subtle">Correo de acceso</p>
            <p className="mt-0.5 break-all text-[15px]">{c.adminEmail}</p>
          </div>
          <div className="rounded-2xl border border-line px-4 py-3">
            <p className="text-xs text-subtle">Estado</p>
            <p className="mt-1">
              <StatusPill status={c.status} />
            </p>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3">
            <div>
              <p className="text-xs text-subtle">Contraseña</p>
              <p className="mt-0.5 text-[15px] tracking-widest">••••••••</p>
            </div>
            <ChangePassword variant="row" />
          </div>
        </div>
      </section>
    </div>
  );
}

