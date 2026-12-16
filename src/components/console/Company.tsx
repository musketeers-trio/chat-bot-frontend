"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { apiBaseUrl, apiIsLive, testConnection } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { goToPanel, usePanelNav } from "@/lib/panel-nav";
import {
  activeKeys,
  companyByEmail,
  createKey,
  GLOBAL_RULES,
  keysOf,
  PROVIDERS,
  removeByok,
  resubmitCompany,
  revokeKey,
  saveByok,
  saveProfile,
  saveRules,
  usePlatform,
  ackCompany,
  type Company as CompanyT,
  type Platform,
  type Provider,
  type Rules,
} from "@/lib/platform";
import { Character } from "../character/Character";
import Link from "next/link";
import { IconBrain, IconBuilding, IconTeam, IconChat, IconCheck, IconMail, IconPulse, IconChevron, IconCode, IconGrid, IconKey, IconRules, IconSparkle, IconX } from "../icons";
import { checkModels, useProviders, type ModelCheck } from "@/lib/providers";
import { SkillsTab } from "./Skills";
import { VBars } from "./charts";
import { ChangePassword } from "./ChangePassword";
import { MuskFab } from "./MuskFab";
import { CompanySupport } from "./Support";
import { Logs } from "./Logs";
import { Embed } from "./Embed";
import { Office } from "./office/Office";
import { Tracking } from "./Tracking";
import { needsAttention, useSupport } from "@/lib/support";
import { Shell } from "./Shell";
import { Field, fmtDate, fmtNum, SecretBanner, StatusPill, Switch } from "./ui";

type Section = "resumen" | "oficina" | "keys" | "integracion" | "skills" | "ia" | "reglas" | "perfil" | "logs" | "seguimiento" | "soporte";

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


export function Company() {
  const p = usePlatform();
  const session = useSession();
  const [section, setSection] = useState<Section>("resumen");
  const [ticket, setTicket] = useState<string | undefined>();
  const support = useSupport();
  usePanelNav(
    "/empresa",
    useCallback(({ s, f }: { s: string; f?: string }) => {
      const ok = s === "resumen" || s === "oficina" || s === "keys" || s === "integracion" || s === "skills" || s === "ia" || s === "reglas" || s === "perfil" || s === "logs" || s === "seguimiento" || s === "soporte";
      setSection(ok ? (s as Section) : "resumen");
      setTicket(s === "soporte" ? f : undefined);
    }, []),
  );
  const open = useCallback((s: Section) => goToPanel({ s }), []);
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
  return (
    <Shell
      title={section === "resumen" || !live ? c.name : { oficina: "Tu oficina", keys: "Keys y conexión", integracion: "Integración", skills: "Skills", ia: "Proveedor de IA", reglas: "Reglas y límites", perfil: "Perfil de la empresa", logs: "Logs", seguimiento: "Seguimiento", soporte: "Soporte" }[section]}
      subtitle="Mi panel"
      tour={live ? { id: `empresa.${session.email}`, steps: COMPANY_TOUR } : undefined}
      active={section}
      onNav={open}
      nav={
        live
          ? [
              { id: "resumen", label: "Resumen", icon: <IconGrid size={19} />, tip: "Estado de tu asistente y siguientes pasos" },
              { id: "oficina", label: "Oficina", icon: <IconTeam size={19} />, tip: "Contrata asistentes, dile a cada uno qué hace y cómo se ve" },
              { id: "keys", label: "Keys", icon: <IconKey size={19} />, badge: activeKeys(keysOf(p, c.id)).length || undefined, tip: "Crea las keys con las que tu app se conecta a Musk" },
              { id: "integracion", label: "Integración", icon: <IconCode size={19} />, tip: "Muestra a Musk dentro de tu plataforma con un snippet" },
              { id: "skills", label: "Skills", icon: <IconSparkle size={19} />, tip: "Dile al asistente qué puede hacer en tu app" },
              { id: "ia", label: "Tu IA", icon: <IconBrain size={19} />, badge: missingAi ? "!" : undefined, hot: missingAi, tip: "Conecta tu proveedor de IA (tu propia key)" },
              { id: "reglas", label: "Reglas", icon: <IconRules size={19} />, tip: "Qué puede decir tu asistente y tus límites de uso" },
              { id: "seguimiento", label: "Seguimiento", icon: <IconChat size={19} />, tip: "Qué le pasa a cada cliente: lo que escribe y sus problemas de conexión" },
              { id: "perfil", label: "Perfil", icon: <IconBuilding size={19} />, tip: "El nombre y el sitio web de tu empresa" },
              { id: "logs", label: "Logs", icon: <IconPulse size={19} />, tip: "Lo que pasó en tu cuenta y cada llamada que hizo tu app" },
              { id: "soporte", label: "Soporte", icon: <IconMail size={19} />, badge: needsAttention(support.tickets, "company") || undefined, hot: needsAttention(support.tickets, "company") > 0, tip: "Escribe al equipo de Musk si necesitas ayuda" },
            ]
          : undefined
      }
    >
      {live ? <Approved c={c} p={p} section={section} go={open} ticket={ticket} /> : <NotApproved c={c} />}
      {live && <CompanyMusk c={c} p={p} go={open} />}
    </Shell>
  );
}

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
          <button className="cbtn cbtn--primary glass-pill mt-6" onClick={() => resubmitCompany()}>
            Pedir revisión otra vez
          </button>
        )}
      </div>
    </section>
  );
}

/* ---------- Musk's floating guide: what is missing, and a way into the chat ---------- */

function CompanyMusk({ c, p, go }: { c: CompanyT; p: Platform; go: (s: Section) => void }) {
  const [open, setOpen] = useState(false);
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

function Approved({ c, p, section, go, ticket }: { c: CompanyT; p: Platform; section: Section; go: (s: Section) => void; ticket: string | undefined }) {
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
  const missing = [hasKey, hasAi].filter((x) => !x).length;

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

      {section === "resumen" && <>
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
          <button className="notice__close" onClick={() => ackCompany()} aria-label="Entendido, cerrar aviso" data-tip="Entendido" data-tip-pos="top" data-tip-align="end">
            <IconX size={16} />
          </button>
        </div>
      )}

      <section className="conn glass rise" aria-label="Estado de tu conexión" data-tour="connection">
        <div className="conn__state" data-live={live}>
          <span className="conn__musk" aria-hidden>
            <Character state="idle" mood={live ? "happy" : "neutral"} size={64} interactive={false} />
          </span>
          <span className="conn__say">
            <b>{live ? "En vivo" : "Casi listo"}</b>
            <small>{live ? "Tu asistente está conectado" : `Te ${missing === 1 ? "falta 1 paso" : "faltan 2 pasos"} para salir en vivo`}</small>
          </span>
        </div>
        <div className="pipe" aria-label="Cómo está conectado">
          <PipeNode name="Tu app" status={hasKey ? "Con key" : "Sin key"} on={hasKey} />
          <span className="pipe__line" data-on={hasKey} aria-hidden />
          <PipeNode name="Musk" status="Activo" on />
          <span className="pipe__line" data-on={hasAi} aria-hidden />
          <PipeNode name="Tu IA" status={c.byok ? PROVIDERS[c.byok.provider].label : "Sin conectar"} on={hasAi} />
        </div>
        {next ? (
          <button className="cbtn cbtn--primary glass-pill conn__cta" onClick={() => go(next.id)}>
            {next.label}
          </button>
        ) : (
          <Link href="/" className="cbtn cbtn--primary glass-pill conn__cta">
            Ir al chat
          </Link>
        )}
      </section>

      <section className="ov" aria-label="Resumen">
        <div className="kpis glass" data-tour="kpis">
          <div className="kpi" data-hot={!hasKey} data-tip="Keys vigentes que conectan tu app con Musk" data-tip-pos="bottom">
            <p className="tile__label">Keys activas</p>
            <p className="tile__n">{fmtNum(activeKeys(keysOf(p, c.id)).length)}</p>
            <p className="tile__hint">{hasKey ? "listas para conectar tu app" : "crea la primera para conectar tu app"}</p>
          </div>
          <div className="kpi" data-tip="Proveedor de IA que usa tu asistente" data-tip-pos="bottom">
            <p className="tile__label">Tu IA</p>
            <p className="tile__n tile__n--sm">{c.byok ? PROVIDERS[c.byok.provider].label : "Sin conectar"}</p>
            <p className="tile__hint">{c.byok ? "tu propia key, sin intermediarios" : "conecta tu proveedor"}</p>
          </div>
          <div className="kpi" data-tip="Solicitudes por minuto que puede hacer tu app" data-tip-pos="bottom">
            <p className="tile__label">Límite</p>
            <p className="tile__n tile__n--sm">{fmtNum(c.limits.rpm)} / min</p>
            <p className="tile__hint">tope de Musk: {fmtNum(c.cap.rpm)}</p>
          </div>
        </div>

        <div className="ovbox glass">
          <div className="pane pane--wide" data-tour="steps">
            <div className="tile__head">
              <h2 className="tile__title">Siguientes pasos</h2>
              <span className="text-xs text-subtle">{steps.length === 0 ? "" : `${steps.length}`}</span>
            </div>
            {steps.length === 0 ? (
              <p className="py-6 text-sm text-muted">Todo configurado.</p>
            ) : (
              <div className="todo">
                {steps.map((t) => (
                  <button key={t.id} className="todo__item" onClick={() => go(t.to)}>
                    <span className="todo__t">
                      <b>{t.title}</b>
                      <small>{t.sub}</small>
                    </span>
                    <span className="todo__tag" style={{ ["--c" as string]: t.color }}>
                      {t.tag}
                    </span>
                    <IconChevron size={16} className="todo__go" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pane">
            <div className="tile__head">
              <h2 className="tile__title">Tu límite vs. el tope</h2>
            </div>
            <VBars
              items={[
                { label: "Req/min", pct: pct(c.limits.rpm, c.cap.rpm), value: `${pct(c.limits.rpm, c.cap.rpm)}%` },
                { label: "Tokens/mes", pct: pct(c.limits.monthlyTokens, c.cap.monthlyTokens), value: `${pct(c.limits.monthlyTokens, c.cap.monthlyTokens)}%` },
              ]}
            />
          </div>
        </div>
      </section>
      </>}

      {section === "oficina" && <Office companyId={c.id} companyName={c.name} actor={c.adminEmail} />}
      {section === "keys" && <KeysTab c={c} p={p} onSecret={setSecret} />}
      {section === "integracion" && <Embed companyId={c.id} />}
      {section === "skills" && <SkillsTab />}
      {section === "ia" && <ProviderTab c={c} />}
      {section === "reglas" && <RulesTab c={c} />}
      {section === "perfil" && <ProfileTab c={c} />}
      {section === "logs" && <Logs p={p} role="company" />}
      {section === "seguimiento" && <Tracking />}
      {section === "soporte" && <CompanySupport key={ticket ?? "all"} initialId={ticket} />}
    </>
  );
}

function PipeNode({ name, status, on }: { name: string; status: string; on: boolean }) {
  return (
    <div className="pipe__node glass" data-on={on}>
      <span className="pipe__dot" />
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold">{name}</span>
        <span className="block text-xs text-muted">{status}</span>
      </span>
    </div>
  );
}

/* Keys + how to connect */
function KeysTab({ c, p, onSecret }: { c: CompanyT; p: Platform; onSecret: (s: { secret: string; label: string }) => void }) {
  const ks = keysOf(p, c.id);
  const [label, setLabel] = useState("");
  const [sureId, setSureId] = useState<string | null>(null);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="glass panel" aria-label="API keys">
        <h2 className="text-lg font-semibold">API keys</h2>
        <p className="mt-1 text-sm text-muted">Con una key tu app le habla a Musk. Se muestra completa solo al crearla.</p>
        <form
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!label.trim()) return;
            void createKey(c.id, label).then((r) => {
              if (!r) return;
              onSecret({ secret: r.secret, label: r.key.label });
              setLabel("");
            });
          }}
        >
          <input aria-label="Nombre de la nueva key" placeholder="Nombre, por ejemplo Producción" className="input !py-2.5 flex-1" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={!label.trim()}>
            Crear key
          </button>
        </form>
        <div className="mt-3">
          {ks.length === 0 && <p className="py-6 text-center text-sm text-muted">Aún no tienes keys.</p>}
          {ks.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-3 first:border-0">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-medium">{k.label}</p>
                <p className="secret text-[13px] text-muted">
                  {k.prefix}…{k.last4} · {k.createdBy === "super" ? "emitida por Musk" : "creada por ti"}
                </p>
              </div>
              {k.revokedAt ? (
                <span className="pill" data-s="revoked">
                  Revocada
                </span>
              ) : sureId === k.id ? (
                <span className="flex items-center gap-2 text-sm">
                  ¿Revocar?
                  <button className="cbtn cbtn--danger !h-8" onClick={() => (revokeKey(k.id), setSureId(null))}>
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

      <Connection />
    </div>
  );
}

function Connection() {
  const [state, setState] = useState<"idle" | "testing" | "ok" | "fail">("idle");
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
    setInfo(r.ok ? `${r.ms} ms${r.simulated ? " · simulada, aún sin backend" : ""}` : "No hubo respuesta del servidor.");
  };

  return (
    <section className="glass panel" aria-label="Conexión">
      <h2 className="text-lg font-semibold">Conecta tu app</h2>
      <p className="mt-1 text-sm text-muted">
        Haz las llamadas desde tu servidor, nunca desde el navegador de tus usuarios. La key va en la cabecera. Las respuestas salen de tu propio proveedor de IA (sección «Tu IA»).
      </p>
      <pre className="secret mt-4 overflow-x-auto rounded-2xl border border-line bg-[var(--glass-solid)] p-4 text-[12.5px] leading-relaxed">{`# 1. Abre una conversación y guarda su id
curl -X POST ${base}/conversations \\
  -H "Authorization: Bearer mk_live_…"

# 2. Envía un mensaje (la respuesta se genera en segundo plano)
curl -X POST ${base}/conversations/ID/messages \\
  -H "Authorization: Bearer mk_live_…" \\
  -H "Content-Type: application/json" \\
  -d '{"text":"Hola"}'

# 3. Lee la respuesta con el id del "run" que devolvió el paso 2
curl -N ${base}/runs/RUN_ID/events \\
  -H "Authorization: Bearer mk_live_…"`}</pre>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="cbtn" onClick={test} disabled={state === "testing"}>
          {state === "testing" ? "Probando…" : "Probar conexión"}
        </button>
        <p role="status" className={`text-sm ${state === "fail" ? "text-danger" : "text-muted"}`}>
          {state === "ok" && `Conectado · ${info}`}
          {state === "fail" && info}
        </p>
      </div>
      {!apiIsLive() && <p className="mt-3 text-[13px] text-subtle">La URL de arriba es de ejemplo hasta que se configure la del backend.</p>}
    </section>
  );
}

/* BYOK */
function ProviderTab({ c }: { c: CompanyT }) {
  const catalog = useProviders();
  const [provider, setProvider] = useState<Provider>(c.byok?.provider ?? "openai");
  const [model, setModel] = useState(c.byok?.model ?? catalog[c.byok?.provider ?? "openai"].models[0]);
  const [secret, setSecret] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  // What the backend found when it tried each model with the key typed above (see "Probar modelos").
  const [checks, setChecks] = useState<ModelCheck[] | null>(null);
  const [checking, setChecking] = useState(false);
  const verdict = (m: string) => checks?.find((x) => x.id === m);

  const pick = (pr: Provider) => {
    setProvider(pr);
    setModel(catalog[pr].models[0]);
    setChecks(null);
  };
  const probe = async () => {
    setChecking(true);
    setErr("");
    const r = await checkModels(provider, secret);
    setChecking(false);
    if (!r.ok) return setErr(r.message);
    setChecks(r.models);
    // Leave the choice on a model that works: the first one that answered, unless the current one did.
    if (r.models.find((m) => m.id === model)?.available !== true) {
      const first = r.models.find((m) => m.available);
      if (first) setModel(first.id);
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (secret.trim().length < 20) return setErr("Esa key parece incompleta. Cópiala completa desde tu proveedor.");
    if (verdict(model)?.available === false) return setErr("Tu key no puede usar ese modelo. Elige uno marcado como disponible.");
    void saveByok({ provider, model, secret }).then((ok) => {
      if (!ok) return;
      setSecret("");
      setErr("");
      setShow(false);
    });
  };

  return (
    <section className="glass panel max-w-2xl" aria-label="Proveedor de IA">
      <h2 className="text-lg font-semibold">Tu proveedor de IA</h2>
      <p className="mt-1 text-sm text-muted">Musk usa tu propia key para generar las respuestas, así que el consumo va a tu cuenta con el proveedor.</p>

      {c.byok && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-[var(--glass-solid)] px-4 py-3">
          <div>
            <p className="text-[15px] font-medium">
              {PROVIDERS[c.byok.provider].label} · {c.byok.model}
            </p>
            <p className="secret text-[13px] text-muted">••••••••{c.byok.last4} · conectada {fmtDate(c.byok.updatedAt)}</p>
          </div>
          <button className="cbtn cbtn--danger !h-8" onClick={() => removeByok()}>
            Quitar
          </button>
        </div>
      )}

      <form onSubmit={submit} className="mt-5 grid gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Proveedor">
            {({ id }) => (
              <select id={id} className="input !py-2.5" value={provider} onChange={(e) => pick(e.target.value as Provider)}>
                {Object.entries(catalog).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Modelo">
            {({ id }) => (
              <select id={id} className="input !py-2.5" value={model} onChange={(e) => setModel(e.target.value)}>
                {(() => {
                  // After a check, offer what the key can see (ours first, then what only the provider lists).
                  const base = checks ? checks.map((x) => x.id) : catalog[provider].models;
                  return base.includes(model) ? base : [model, ...base];
                })().map((m) => (
                  <option key={m} value={m} disabled={verdict(m)?.available === false}>
                    {m}
                    {verdict(m)?.available === true ? " · disponible" : verdict(m)?.available === false ? " · no disponible" : verdict(m) ? " · sin probar" : ""}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        {!catalog[provider].supported && (
          <p role="note" className="rounded-2xl border border-line bg-[var(--glass-solid)] px-4 py-3 text-[13px] text-muted">
            Hoy solo las keys de Google responden. Puedes guardar la de {catalog[provider].label}, pero las llamadas que la necesiten fallarán hasta que lo soportemos.
          </p>
        )}
        <Field label={c.byok ? "Reemplazar la key" : "Key del proveedor"} hint="Se guarda cifrada y no se vuelve a mostrar." error={err}>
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
                  setChecks(null); // the results belong to the key that was tried
                }}
              />
              <button type="button" aria-pressed={show} onClick={() => setShow((v) => !v)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-muted hover:text-fg">
                {show ? "Ocultar" : "Ver"}
              </button>
            </div>
          )}
        </Field>
        {checks && (
          <ul className="grid gap-1.5 rounded-2xl border border-line bg-[var(--glass-solid)] px-4 py-3 text-[13.5px]" aria-label="Modelos probados con tu key">
            {checks.map((m) => (
              <li key={m.id} className="flex flex-wrap items-baseline gap-x-2" title={m.detail}>
                <span aria-hidden>{m.available === null ? "·" : m.available ? "✓" : "✗"}</span>
                <code className="secret">{m.id}</code>
                <span className={m.available === false ? "text-danger" : "text-muted"}>
                  {m.available === null ? "lo lista el proveedor; aún sin probar" : m.available ? "responde" : m.reason}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="cbtn" type="button" onClick={probe} disabled={secret.trim().length < 8 || checking}>
            {checking ? "Probando…" : "Probar modelos con esta key"}
          </button>
          <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={!secret}>
            {c.byok ? "Actualizar" : "Conectar"}
          </button>
        </div>
      </form>
    </section>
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
            void saveProfile({ name: nameT, domain: domainT }).then((ok) => {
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
              void saveRules(rules, { rpm: rpmN, monthlyTokens: tokN }).then(setSaved);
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
