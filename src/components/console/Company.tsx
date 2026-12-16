"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSession } from "@/lib/auth";
import { goToPanel, usePanelNav } from "@/lib/panel-nav";
import { needsAttention, useSupport } from "@/lib/support";
import { onCopilotOpen, openCopilot } from "@/lib/copilot";
import {
  activeKeys,
  companyByEmail,
  createCompany,
  GLOBAL_RULES,
  keysOf,
  PROVIDERS,
  resubmitCompany,
  saveProfile,
  saveRules,
  syncCompanyFromBackend,
  usePlatform,
  ackCompany,
  type Company as CompanyT,
  type Platform,
  type Rules,
} from "@/lib/platform";
import { Character } from "../character/Character";
import Link from "next/link";
import { IconBuilding, IconTeam, IconCheck, IconMail, IconPulse, IconChevron, IconGrid, IconRules, IconSparkle, IconX, IconShield, IconChat, IconBulb } from "../icons";
import { CompanyKnowledge } from "./Knowledge";
import { Integrations } from "./Integrations";
import { McpNotice } from "./McpNotice";
import { knowledgeOf, requestBeta, SOURCE_KINDS, useKnowledge, type CompanyKnowledge as CompanyKnowledgeState } from "@/lib/knowledge";
import { HBars } from "./charts";
import { ChangePassword } from "./ChangePassword";
import { MuskFab } from "./MuskFab";
import { CompanySupport } from "./Support";
import { Logs } from "./Logs";
import { Office } from "./office/Office";
import { Team } from "./Team";
import { Dots } from "./Dots";
import { Avatars } from "./Avatars";
import { Shell } from "./Shell";
import { Field, fmtDate, fmtNum, SecretBanner, StatusPill, Switch } from "./ui";

type Section = "resumen" | "oficina" | "equipo" | "dots" | "avatares" | "keys" | "ia" | "reglas" | "perfil" | "logs" | "soporte" | "conocimiento";

const COMPANY_TOUR = [
  { title: "Bienvenido a tu panel", body: "Aquí conectas tu app con Musk y decides cómo se comporta tu asistente. Te lo muestro en 30 segundos." },
  { target: ['[data-tour="nav"]'], title: "Secciones", body: "Resumen, Keys, Tu IA y Reglas. Si a una sección le falta algo, verás un aviso." },
  { target: ['[data-tour="connection"]'], title: "Estado de la conexión", body: "Tu app → Musk → tu IA. Cada punto en verde es una parte que ya funciona." },
  { target: ['[data-tour="kpis"]'], title: "Tus números", body: "Keys activas, tu proveedor de IA y cuántas solicitudes por minuto puede hacer tu app." },
  { target: ['[data-tour="steps"]'], title: "Siguientes pasos", body: "Lo que te falta para dejar tu asistente listo. Toca uno y te llevo." },
  { target: ['[data-tour="tools"]'], title: "Volver al chat", body: "Este botón azul te lleva de vuelta al chat para probar tu asistente. También sirve tocar el logo." },
  { target: ['[data-tour="copilot"]'], title: "Musk te acompaña", body: "Esta burbuja te dice qué te falta y te lleva directo. Cuando todo esté listo, te lleva al chat." },
  { target: ['[data-tour="help"]'], title: "¿Te perdiste?", body: "Toca aquí y te repito este recorrido cuando quieras." },
];


/** First visit without a company (e.g. signed in with Google): ask its name, then it goes to review. */
function NameCompany({ email, suggested }: { email: string; suggested: string }) {
  const [name, setName] = useState(suggested);
  return (
    <section className="hero glass rise" aria-label="Tu empresa">
      <form
        className="grid max-w-md gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length >= 2) createCompany(email, name);
        }}
      >
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">¿Cómo se llama tu empresa?</h2>
          <p className="mt-1 text-sm text-muted">La revisamos y te avisamos en este panel cuando esté aprobada.</p>
        </div>
        <Field label="Nombre de la empresa">
          {({ id }) => <input id={id} autoFocus autoComplete="organization" className="input" value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <button type="submit" className="cbtn cbtn--primary glass-pill justify-self-start !h-11" disabled={name.trim().length < 2}>
          Solicitar acceso
        </button>
      </form>
    </section>
  );
}

export function Company() {
  const p = usePlatform();
  const session = useSession();
  const [section, setSection] = useState<Section>("resumen");
  const [ticket, setTicket] = useState<string | undefined>();
  const support = useSupport();
  usePanelNav(
    "/empresa",
    useCallback(({ s, f }: { s: string; f?: string }) => {
      const ok = s === "resumen" || s === "oficina" || s === "equipo" || s === "dots" || s === "avatares" || s === "keys" || s === "ia" || s === "reglas" || s === "perfil" || s === "logs" || s === "soporte" || s === "conocimiento";
      setSection(ok ? (s as Section) : "resumen");
      setTicket(s === "soporte" ? f : undefined);
    }, []),
  );
  const open = useCallback((s: Section) => goToPanel({ s }), []);
  const kstore = useKnowledge(p?.companies);
  // With a real backend, the company's status and settings come from it, not from this browser.
  // Re-read every 15 s so an approval shows up on its own, as the review screen promises.
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_API_URL || !session?.email) return;
    void syncCompanyFromBackend();
    const t = window.setInterval(() => void syncCompanyFromBackend(), 15_000);
    return () => window.clearInterval(t);
  }, [session?.email]);
  if (!p || !session) return null;
  const c = companyByEmail(p, session.email);

  if (!c) {
    return (
      <Shell title="Mi panel" subtitle={session.company || "Empresa"}>
        <NameCompany email={session.email} suggested={session.company} />
      </Shell>
    );
  }

  const live = c.status === "approved";
  const missingAi = live && !c.byok;
  const kn = knowledgeOf(kstore.st, c.id, kstore.now);
  return (
    <Shell
      title={!live ? c.name : section === "resumen" ? "Hoy" : { oficina: "Tu oficina", equipo: "Equipo y permisos", dots: "Dots", avatares: "Avatares", keys: "Integraciones", ia: "Integraciones", reglas: "Reglas y límites", perfil: "Perfil de la empresa", logs: "Logs", soporte: "Soporte", conocimiento: "Conocimiento de marca" }[section]}
      subtitle="Mi panel"
      hideTitle={live && section === "resumen"}
      tour={live ? { id: `empresa.${session.email}`, steps: COMPANY_TOUR } : undefined}
      active={section === "ia" ? "keys" : section}
      onNav={open}
      nav={
        live
          ? [
              { id: "resumen", label: "Hoy", icon: <IconGrid size={19} />, tip: "Estado de tu asistente y siguientes pasos" },
              { id: "oficina", label: "Oficina", icon: <IconTeam size={19} />, tip: "Contrata asistentes, dile a cada uno qué hace y cómo se ve" },
              { id: "equipo", label: "Equipo", icon: <IconShield size={19} />, tip: "Tus empleados y agentes, y qué puede hacer cada uno" },
              { id: "dots", label: "Dots", icon: <IconChat size={19} />, tip: "Ayudantes que pones dentro de tus plataformas" },
              { id: "avatares", label: "Avatares", icon: <IconBulb size={19} />, tip: "Prototipos de tu marca y sus emociones" },
              { id: "keys", label: "Integraciones", short: "Conexión", icon: <IconFlow />, badge: missingAi ? "!" : activeKeys(keysOf(p, c.id)).length || undefined, hot: missingAi, tip: "Tu app, tu IA y lo que alimenta a Musk, conectados" },
              { id: "reglas", label: "Reglas", icon: <IconRules size={19} />, tip: "Qué puede decir tu asistente y tus límites de uso" },
              { id: "logs", label: "Logs", icon: <IconPulse size={19} />, tip: "Lo que pasó en tu cuenta y cada llamada que hizo tu app" },
              { id: "soporte", label: "Soporte", icon: <IconMail size={19} />, badge: needsAttention(support.tickets, "company") || undefined, hot: needsAttention(support.tickets, "company") > 0, tip: "Escribe al equipo de Musk si necesitas ayuda" },
              { id: "perfil", label: "Perfil", icon: <IconBuilding size={19} />, tip: "El nombre y el sitio web de tu empresa" },
              { id: "conocimiento", label: "Conocimiento", icon: <IconSparkle size={19} />, badge: "Beta", tip: kn.enabled ? "Enséñale a Musk tu marca: sitio, CRM y documentos" : "Beta: conoce qué es y pide acceso" },
            ]
          : undefined
      }
    >
      {live && process.env.NEXT_PUBLIC_API_URL && <McpNotice className="mb-5" onReview={() => open("keys")} />}
      {live ? <Approved c={c} p={p} section={section} go={open} ticket={ticket} kn={kn} /> : <NotApproved c={c} />}
      {live && <CompanyMusk c={c} p={p} go={open} />}
    </Shell>
  );
}

/** Integrations: three linked nodes */
const IconFlow = () => (
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="4" width="6" height="6" rx="2" />
    <rect x="15" y="4" width="6" height="6" rx="2" />
    <rect x="9" y="15" width="6" height="6" rx="2" />
    <path d="M9 7h6M6 10v2a3 3 0 0 0 3 3M18 10v2a3 3 0 0 1-3 3" />
  </svg>
);

/* ---------- not live yet ---------- */

function NotApproved({ c }: { c: CompanyT }) {
  const copy = {
    pending: {
      title: "Estamos revisando tu empresa",
      body: "Cuando el equipo de Musk la apruebe podrás crear tus keys, conectar tu proveedor de IA y abrir el chat. Esta pantalla se actualiza sola.",
    },
    rejected: { title: "No pudimos aprobar tu solicitud", body: "Revisa el motivo, corrige lo que haga falta y vuelve a pedir la revisión." },
    suspended: { title: "Tu cuenta está suspendida", body: "Tus keys dejaron de funcionar mientras dure la suspensión. Escríbele al equipo de Musk para resolverlo." },
    approved: { title: "", body: "" },
  }[c.status];

  return (
    <section className="hero glass rise" aria-label="Estado de tu empresa">
      <div className="hero__orb" aria-hidden>
        <Character state={c.status === "pending" ? "thinking" : "idle"} mood="neutral" size={132} interactive={false} />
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
              <span>Revisión de Musk</span>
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
          <button className="cbtn cbtn--primary glass-pill mt-6" onClick={() => resubmitCompany(c.id)}>
            Pedir revisión otra vez
          </button>
        )}
      </div>
    </section>
  );
}

/* ---------- Musk's floating guide: what is missing, and a way into the chat ---------- */

/** "juan.perez@x.com" → "Juan" (for greetings; never show an email as a name) */
const greetName = (email?: string) => {
  const w = ((email ?? "").split("@")[0].match(/^[a-záéíóúüñ]+/i) ?? [""])[0];
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : "equipo";
};

function CompanyMusk({ c, p, go }: { c: CompanyT; p: Platform; go: (s: Section) => void }) {
  const [open, setOpen] = useState(false);
  // "Pregúntale a Musk" (sidebar, ⌘K) opens this guide
  useEffect(() => onCopilotOpen(() => setOpen(true)), []);
  const hasKey = activeKeys(keysOf(p, c.id)).length > 0;
  const hasAi = !!c.byok;
  const todo: { id: Section; title: string; sub: string }[] = [];
  if (!hasKey) todo.push({ id: "keys", title: "Crea tu primera key", sub: "Es lo que conecta tu app con Musk" });
  if (!hasAi) todo.push({ id: "ia", title: "Conecta tu proveedor de IA", sub: "Musk usa tu propia key, sin intermediarios" });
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
        nudge={ready ? "Tu asistente está en vivo. ¿Lo probamos en el chat?" : todo.length === 1 ? "Te falta 1 paso para salir en vivo. Te llevo." : "Te faltan 2 pasos para salir en vivo. Te llevo."}
        nudgeKey={`empresa.${c.id}.${todo.length}`}
        tip={ready ? "Musk · ir al chat" : `Musk · te faltan ${todo.length} ${todo.length === 1 ? "paso" : "pasos"}`}
        mood={ready ? "happy" : "neutral"}
        onOpen={() => setOpen(true)}
      />
    );
  }
  return createPortal(
    <section className="cpwin cpwin--guide glass" role="dialog" aria-label="Musk te guía">
      <header className="cpwin__head">
        <div className="cpwin__orb" aria-hidden>
          <Character state="idle" mood={ready ? "happy" : "neutral"} size={44} interactive={false} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-subtle">Musk · tu guía</p>
          <p className="cpwin__title">{ready ? "Todo listo. Tu asistente está en vivo." : todo.length === 1 ? "Te falta 1 paso para salir en vivo." : "Te faltan 2 pasos para salir en vivo."}</p>
        </div>
        <button type="button" className="cpwin__x" aria-label="Cerrar" data-tip="Cerrar" data-tip-pos="bottom" data-tip-align="end" onClick={() => setOpen(false)}>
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
      <Link href="/" className="cbtn cbtn--primary glass-pill justify-center">
        Ir al chat
      </Link>
    </section>,
    document.body,
  );
}

/* ---------- live ---------- */

function Approved({ c, p, section, go, ticket, kn }: { c: CompanyT; p: Platform; section: Section; go: (s: Section) => void; ticket: string | undefined; kn: CompanyKnowledgeState }) {
  const [secret, setSecret] = useState<{ secret: string; label: string } | null>(null);
  const hasKey = activeKeys(keysOf(p, c.id)).length > 0;
  const hasAi = !!c.byok;
  const hasRules = c.rules.onlyMyBusiness || c.rules.noPrices || c.rules.handoff || c.rules.hidePersonalData || !!c.rules.extra;
  const live = hasKey && hasAi;
  const next: { id: Section; label: string } | null = !hasKey
    ? { id: "keys", label: "Crear mi primera key" }
    : !hasAi
      ? { id: "ia", label: "Conectar mi proveedor de IA" }
      : !hasRules
        ? { id: "reglas", label: "Definir mis reglas" }
        : null;

  const issued = keysOf(p, c.id).filter((k) => k.createdBy === "super" && !k.revokedAt);

  const steps: { id: string; title: string; sub: string; tag: string; color: string; to: Section }[] = [];
  if (!hasKey) steps.push({ id: "k", title: "Crea tu primera key", sub: "Es lo que conecta tu app con Musk", tag: "Paso 1", color: "#6366f1", to: "keys" });
  if (!hasAi) steps.push({ id: "i", title: "Conecta tu proveedor de IA", sub: "Musk usa tu propia key, sin intermediarios", tag: hasKey ? "Paso 2" : "Pendiente", color: "#f59e0b", to: "ia" });
  if (!hasRules) steps.push({ id: "r", title: "Define tus reglas", sub: "Qué puede y qué no puede decir tu asistente", tag: "Recomendado", color: "#10b981", to: "reglas" });
  if (hasKey && hasAi) steps.push({ id: "t", title: "Prueba la conexión", sub: "Confirma que tu servidor llega a Musk", tag: "Listo", color: "#10b981", to: "keys" });
  const pct = (a: number, b: number) => Math.round((a / Math.max(1, b)) * 100);

  return (
    <>
      {secret && <SecretBanner secret={secret.secret} label={secret.label} onDone={() => setSecret(null)} />}

      {section === "conocimiento" && <CompanyKnowledge c={c} />}
      {section === "resumen" && <>
      <div className="today">
        <div className="today__hero today__hero--setup" data-tour="connection">
          <div className="today__lead">
            <p className="today__hello" role="heading" aria-level={2}>
              {c.name.includes("@") ? `Hola, ${greetName(c.adminEmail)}.` : `Hola, equipo ${c.name}.`}
            </p>
            <div className="brief">
              <span className="brief__orb">
                <Character state="idle" mood={live && hasRules ? "happy" : "neutral"} size={48} interactive={false} />
              </span>
              <div className="min-w-0">
                <p className="brief__text">
                  {!hasKey
                    ? "Para empezar, crea tu primera key: es lo que conecta tu app conmigo."
                    : !hasAi
                      ? "Ya casi: conecta tu proveedor de IA y salgo en vivo para tus clientes."
                      : !hasRules
                        ? "Estoy en vivo. Define tus reglas, así sé qué puedo decir y qué no."
                        : `Estoy en vivo y atendiendo por ${c.name.includes("@") ? "ustedes" : c.name}.`}
                </p>
                <div className="brief__acts">
                  {next ? (
                    <button className="cbtn cbtn--primary glass-pill" onClick={() => go(next.id)}>
                      {next.label}
                    </button>
                  ) : (
                    <Link href="/" className="cbtn cbtn--primary glass-pill">
                      Ir al chat
                    </Link>
                  )}
                  <button className="cbtn" onClick={() => openCopilot()}>
                    Pregúntale a Musk
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="setup glass" data-tour="steps">
            <div className="tile__head">
              <h2 className="tile__title">Puesta en marcha</h2>
              <span className="text-xs text-subtle">{[hasKey, hasAi, hasRules, !!kn.profile].filter(Boolean).length} de 4</span>
            </div>
            <div className="setup__bar" aria-hidden>
              {[hasKey, hasAi, hasRules, !!kn.profile].map((on, i) => (
                <i key={i} data-on={on || undefined} />
              ))}
            </div>
            <ul>
              {(
                [
                  { done: hasKey, label: "Crear tu key", to: "keys" },
                  { done: hasAi, label: "Conectar tu IA", to: "ia" },
                  { done: hasRules, label: "Definir tus reglas", to: "reglas" },
                ] as const
              ).map((st) => (
                <li key={st.label} data-done={st.done} data-next={next?.id === st.to}>
                  <button type="button" onClick={() => go(st.to)}>
                    <span className="setup__mark" aria-hidden>
                      {st.done && <IconCheck size={12} />}
                    </span>
                    {st.label}
                    <span className="sr-only">{st.done ? " (hecho)" : " (pendiente)"}</span>
                  </button>
                </li>
              ))}
              <li data-done={!!kn.profile}>
                <button type="button" onClick={() => go("conocimiento")}>
                  <span className="setup__mark" aria-hidden>
                    {kn.profile && <IconCheck size={12} />}
                  </span>
                  Enseñarle sobre tu marca
                  <span className="beta">{kn.enabled ? "Beta" : kn.requestedAt ? "Pedida" : "Pídela"}</span>
                </button>
              </li>
            </ul>
          </div>
        </div>

        {c.notice && (
          <div className="notice rise" role="status">
            <span className="notice__icon" aria-hidden>
              <IconCheck size={16} />
            </span>
            <div className="notice__text">
              <b>{c.notice === "approved" ? "¡Fuiste aprobado!" : "Tu cuenta está activa otra vez."}</b>{" "}
              <span>
                Tu tope: {fmtNum(c.cap.rpm)} req/min y {fmtNum(c.cap.monthlyTokens)} tokens/mes.
                {issued.length > 0 && ` El equipo de Musk te emitió ${issued.length === 1 ? "la key" : "las keys"} ${issued.map((k) => `«${k.label}» (…${k.last4})`).join(", ")}; te la entregan aparte.`}
              </span>
            </div>
            <button className="notice__close" onClick={() => ackCompany(c.id)} aria-label="Entendido, cerrar aviso" data-tip="Entendido" data-tip-pos="top" data-tip-align="end">
              <IconX size={16} />
            </button>
          </div>
        )}

        <div className="today__grid today__grid--even">
          <div className="card glass" data-tour="kpis">
            <div className="tile__head">
              <h2 className="tile__title">Tus límites</h2>
              <span className="text-xs text-subtle">frente al tope de Musk</span>
            </div>
            <HBars
              items={[
                { label: "Req/min", pct: pct(c.limits.rpm, c.cap.rpm), value: `${pct(c.limits.rpm, c.cap.rpm)}%`, tip: `${fmtNum(c.limits.rpm)} de ${fmtNum(c.cap.rpm)} req/min` },
                { label: "Tokens/mes", pct: pct(c.limits.monthlyTokens, c.cap.monthlyTokens), value: `${pct(c.limits.monthlyTokens, c.cap.monthlyTokens)}%`, tip: `${fmtNum(c.limits.monthlyTokens)} de ${fmtNum(c.cap.monthlyTokens)} tokens/mes` },
              ]}
            />
            <p className="card__note">
              {fmtNum(activeKeys(keysOf(p, c.id)).length)} {activeKeys(keysOf(p, c.id)).length === 1 ? "key activa" : "keys activas"} · IA: {c.byok ? PROVIDERS[c.byok.provider].label : "sin conectar"}
            </p>
          </div>
          <div className="card glass">
            <div className="tile__head">
              <h2 className="tile__title flex items-center gap-2">
                Conocimiento de marca <span className="beta !ml-0">Beta</span>
              </h2>
              <button type="button" className="text-xs font-medium text-[var(--accent)]" onClick={() => go("conocimiento")}>
                {kn.enabled ? "Abrir" : "Ver qué es"}
              </button>
            </div>
            <p className="text-sm leading-relaxed text-muted">
              {!kn.enabled
                ? kn.requestedAt
                  ? "Pediste la beta. El equipo de Musk te avisará aquí cuando la activen."
                  : "Conecta tu sitio, tu CRM y tus documentos para que Musk aprenda tu propuesta de valor y tu voz. Está en beta: pide acceso."
                : kn.learning
                  ? "Musk está leyendo tus fuentes. En unos segundos verás lo que aprendió."
                  : kn.profile
                    ? `Musk ya conoce tu marca${kn.suggestions.length ? ` y tiene ${kn.suggestions.length} ${kn.suggestions.length === 1 ? "sugerencia" : "sugerencias"} para ti` : ""}.`
                    : "Conecta de dónde aprende Musk, así responde con tu propuesta de valor y tu voz, y te sugiere mejoras."}
            </p>
            {!kn.enabled && !kn.requestedAt && (
              <button type="button" className="cbtn cbtn--primary glass-pill mt-1 justify-self-start" onClick={() => requestBeta(c.id)}>
                Pedir acceso a la beta
              </button>
            )}
            <div className="srcs">
              {(Object.keys(SOURCE_KINDS) as (keyof typeof SOURCE_KINDS)[]).map((kind) => {
                const n = kn.sources.filter((s) => s.kind === kind).length;
                return (
                  <button key={kind} type="button" onClick={() => go("conocimiento")}>
                    {SOURCE_KINDS[kind].label}
                    <small>{n ? `${n} conectada${n === 1 ? "" : "s"}` : kn.enabled ? "Conectar" : SOURCE_KINDS[kind].hint}</small>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      </>}

      {section === "oficina" && <Office companyId={c.id} companyName={c.name} actor={c.adminEmail} />}
      {section === "equipo" && <Team company={c} canOpenOffice />}
      {section === "dots" && <Dots company={c} canOpenAvatars />}
      {section === "avatares" && <Avatars companyId={c.id} canOpenDots />}
      {(section === "keys" || section === "ia") && <Integrations key={section} c={c} p={p} kn={kn} go={go} focus={section} onSecret={setSecret} />}
      {section === "reglas" && <RulesTab c={c} />}
      {section === "perfil" && <ProfileTab c={c} />}
      {section === "logs" && <Logs p={p} role="company" />}
      {section === "soporte" && <CompanySupport key={ticket ?? "all"} initialId={ticket} />}
    </>
  );
}


/* Rules + limits */
const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
/** "https://www.Acme.com/ruta" -> "www.acme.com" */
const cleanDomain = (v: string) => v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "");

function ProfileTab({ c }: { c: CompanyT }) {
  const [name, setName] = useState(c.name);
  const [domain, setDomain] = useState(c.domain);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const nameT = name.replace(/\s+/g, " ").trim();
  const domainT = cleanDomain(domain);
  const nameErr = nameT.length < 2 ? "Escribe el nombre de tu empresa." : nameT.length > 60 ? "Máximo 60 caracteres." : "";
  const domainErr = !DOMAIN_RE.test(domainT) ? "Escribe el sitio web, por ejemplo acme.com." : "";
  const changed = nameT !== c.name || domainT !== c.domain;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="glass panel" aria-label="Datos de la empresa">
        <h2 className="text-lg font-semibold">Datos de la empresa</h2>
        <p className="mt-1 text-sm text-muted">Tu cuenta sigue activa mientras los editas. Cada cambio queda en el historial de actividad.</p>
        <form
          className="mt-4 grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (nameErr || domainErr || !changed || busy) return;
            setBusy(true);
            void saveProfile(c.id, { name: nameT, domain: domainT }).then((ok) => {
              setSaved(ok);
              setBusy(false);
              if (ok) {
                setName(nameT);
                setDomain(domainT);
              }
            });
          }}
        >
          <Field label="Nombre de la empresa" error={name !== c.name ? nameErr : ""}>
            {({ id, describedBy }) => (
              <input id={id} aria-describedby={describedBy} className="input !py-2.5" maxLength={80} value={name} onChange={(e) => (setName(e.target.value), setSaved(false))} autoComplete="organization" />
            )}
          </Field>
          <Field label="Sitio web" hint="Sin https://. Lo usamos para verificar que la empresa es real." error={domain !== c.domain ? domainErr : ""}>
            {({ id, describedBy }) => (
              <input id={id} aria-describedby={describedBy} className="input !py-2.5" inputMode="url" value={domain} onChange={(e) => (setDomain(e.target.value), setSaved(false))} autoCapitalize="none" spellCheck={false} />
            )}
          </Field>
          <div className="flex items-center gap-3">
            <button type="submit" className="cbtn cbtn--primary glass-pill" disabled={!!nameErr || !!domainErr || !changed || busy}>
              {busy ? "Guardando…" : "Guardar cambios"}
            </button>
            <span role="status" className="text-sm text-muted">
              {saved && !changed && "Guardado"}
            </span>
          </div>
        </form>
      </section>

      <section className="glass panel self-start" aria-label="Acceso a la cuenta">
        <h2 className="text-lg font-semibold">Acceso</h2>
        <p className="mt-1 text-sm text-muted">Con este correo inicias sesión, por eso no se edita aquí. Si necesitas cambiarlo, escríbele al equipo de Musk.</p>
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

function RulesTab({ c }: { c: CompanyT }) {
  const [rules, setRules] = useState<Rules>(c.rules);
  const [rpm, setRpm] = useState(String(c.limits.rpm));
  const [tokens, setTokens] = useState(String(c.limits.monthlyTokens));
  const [saved, setSaved] = useState(false);
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => {
    setRules((r) => ({ ...r, [k]: v }));
    setSaved(false);
  };
  const rpmN = Number(rpm);
  const tokN = Number(tokens);
  const rpmErr = rpmN > c.cap.rpm ? `El máximo para tu empresa es ${fmtNum(c.cap.rpm)}.` : rpmN < 1 ? "Escribe un número mayor a 0." : "";
  const tokErr = tokN > c.cap.monthlyTokens ? `El máximo para tu empresa es ${fmtNum(c.cap.monthlyTokens)}.` : tokN < 1 ? "Escribe un número mayor a 0." : "";

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="glass panel" aria-label="Reglas">
        <h2 className="text-lg font-semibold">Reglas de Musk</h2>
        <p className="mt-1 text-sm text-muted">Estas reglas son de la plataforma y siempre aplican. Tú solo puedes añadir restricciones.</p>
        <ul className="mt-4 grid gap-2 text-[14.5px]">
          {GLOBAL_RULES.map((r) => (
            <li key={r} className="flex gap-3 rounded-2xl border border-line px-4 py-2.5 text-muted">
              <span aria-hidden className="text-subtle">
                ·
              </span>
              {r}
            </li>
          ))}
        </ul>
        <p className="mt-6 mb-3 text-sm font-medium">Tus restricciones</p>
        <div className="grid gap-2">
          <Switch checked={rules.onlyMyBusiness} onChange={(v) => set("onlyMyBusiness", v)} label="Solo temas de mi negocio" hint="Musk no responde fuera de lo que hace tu empresa." />
          <Switch checked={rules.noPrices} onChange={(v) => set("noPrices", v)} label="No hablar de precios" hint="Dirige esas preguntas a tu equipo comercial." />
          <Switch checked={rules.handoff} onChange={(v) => set("handoff", v)} label="Pasar a una persona si se pide" />
          <Switch checked={rules.hidePersonalData} onChange={(v) => set("hidePersonalData", v)} label="Ocultar datos personales en las respuestas" />
        </div>
        <div className="mt-4">
          <Field label="Instrucciones propias" hint="Solo pueden restringir lo que Musk hace, no ampliarlo.">
            {({ id, describedBy }) => (
              <textarea id={id} aria-describedby={describedBy} rows={3} maxLength={600} className="input !py-2.5 !text-[15px]" value={rules.extra} onChange={(e) => set("extra", e.target.value)} />
            )}
          </Field>
        </div>
      </section>

      <section className="glass panel self-start" aria-label="Límites">
        <h2 className="text-lg font-semibold">Límites de uso</h2>
        <p className="mt-1 text-sm text-muted">Pon topes más bajos que el máximo de tu plan para controlar el gasto.</p>
        <div className="mt-4 grid gap-4">
          <Field label="Requests por minuto" hint={`Máximo ${fmtNum(c.cap.rpm)}`} error={rpmErr}>
            {({ id, describedBy }) => (
              <input id={id} aria-describedby={describedBy} aria-invalid={rpmErr ? true : undefined} inputMode="numeric" className="input !py-2.5" value={rpm} onChange={(e) => (setRpm(e.target.value.replace(/\D/g, "")), setSaved(false))} />
            )}
          </Field>
          <Field label="Tokens por mes" hint={`Máximo ${fmtNum(c.cap.monthlyTokens)}`} error={tokErr}>
            {({ id, describedBy }) => (
              <input id={id} aria-describedby={describedBy} aria-invalid={tokErr ? true : undefined} inputMode="numeric" className="input !py-2.5" value={tokens} onChange={(e) => (setTokens(e.target.value.replace(/\D/g, "")), setSaved(false))} />
            )}
          </Field>
        </div>
        <div className="mt-6 flex items-center gap-3">
          <button
            className="cbtn cbtn--primary glass-pill"
            disabled={!!rpmErr || !!tokErr}
            onClick={() => {
              saveRules(c.id, rules, { rpm: rpmN, monthlyTokens: tokN });
              setSaved(true);
            }}
          >
            Guardar cambios
          </button>
          <span role="status" className="text-sm text-muted">
            {saved && "Guardado"}
          </span>
        </div>
      </section>
    </div>
  );
}
