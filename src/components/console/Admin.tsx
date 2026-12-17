"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { goToPanel, usePanelNav } from "@/lib/panel-nav";
import { CATEGORIES, needsAttention, useSupport, type Ticket } from "@/lib/support";
import { onCopilotOpen, openCopilot as openCopilotNow } from "@/lib/copilot";
import { ask, SUGGESTIONS, type Reply } from "@/lib/admin-agent";
import {
  activeKeys,
  approveCompany,
  createCompanyBySuper,
  createKey,
  keysOf,
  PROVIDERS,
  REMOTE,
  rejectCompany,
  reactivateCompany,
  revokeKey,
  setCap,
  suspendCompany,
  usePlatform,
  type Company,
  type CompanyStatus,
  type Platform,
} from "@/lib/platform";
import { Character, type BotState } from "../character/Character";
import { IconBuilding, IconChat, IconChevron, IconGrid, IconKey, IconMail, IconPulse, IconShield, IconSparkle, IconTeam, IconX } from "../icons";
import { AdminKnowledge } from "./Knowledge";
import { betaRequests, setBeta, useKnowledge } from "@/lib/knowledge";
import { HBars, Spark } from "./charts";
import { Tracking } from "./Tracking";
import { Users } from "./Users";
import { useSession } from "@/lib/auth";
import { MuskFab } from "./MuskFab";
import { AdminSupport } from "./Support";
import { Logs } from "./Logs";
import { Office } from "./office/Office";
import { Team } from "./Team";
import { Dots } from "./Dots";
import { Avatars } from "./Avatars";
import { Shell, type Experience } from "./Shell";
import { activationFunnel, atRisk, exampleUsage, platformAlerts, reviewTime } from "@/lib/admin-metrics";
import { DangerBtn, Field, fmtAgo, fmtDate, fmtNum, fmtShort, SecretBanner, Sheet, StatusPill, Switch, Tabs } from "./ui";

type Section = "resumen" | "empresas" | "oficina" | "gestion" | "keys" | "usuarios" | "logs" | "seguimiento" | "soporte" | "conocimiento";
type Filter = "todas" | CompanyStatus;
type Secret = { secret: string; label: string };

const ADMIN_TOUR = [
  { title: "Bienvenido a Administración", body: "Te muestro en 30 segundos cómo funciona el panel. Puedes saltarlo cuando quieras." },
  { target: ['[data-tour="nav"]'], title: "Secciones", body: "Hoy, Empresas, Oficina, Keys, Soporte y Logs. El número te avisa cuando algo espera por ti." },
  { target: ['[data-tour="copilot"]'], title: "Maker, tu copiloto", body: "Escríbele con tus palabras: “¿qué hay pendiente?” o “aprueba a Nubex”. Antes de actuar te pide confirmación." },
  { target: ['[data-tour="kpis"]'], title: "Los números clave", body: "Empresas por aprobar, activas y keys vigentes. El punto naranja significa que algo te espera." },
  { target: ['[data-tour="todo"]'], title: "Para revisar", body: "Accesos y soporte en una sola cola. Toca uno y lo resuelves ahí mismo, sin salir de la página." },
  { target: ['[data-tour="tools"]'], title: "Volver al chat", body: "Este botón azul te lleva siempre de vuelta al chat con Maker. También sirve tocar el logo." },
  { target: ['[data-tour="help"]'], title: "¿Te perdiste?", body: "Toca aquí y te repito este recorrido cuando quieras." },
];


const FREE_MAIL = /^(gmail|hotmail|outlook|yahoo|icloud|live|proton|protonmail)\./i;
const hue = (s: string) => `${(Array.from(s).reduce((a, c) => a + c.charCodeAt(0), 0) * 37) % 360}deg`;

/**
 * The same four areas as the company panel (top switcher): home, the companies, the connection and the follow-up.
 * Each one gathers the sections that answer one job of the Maker team.
 */
const ADMIN_EXPERIENCES: Experience<Section>[] = [
  { id: "hoy", label: "Hoy", icon: <IconGrid size={20} />, sections: ["resumen", "soporte"], tip: "Lo que necesita tu atención y cómo va la plataforma" },
  { id: "empresas", label: "Empresas", icon: <IconBuilding size={20} />, sections: ["empresas", "oficina", "gestion"], tip: "Aprueba y suspende empresas, mira su oficina y su equipo" },
  { id: "conexion", label: "Conexión", icon: <IconKey size={20} />, sections: ["keys", "usuarios", "conocimiento"], tip: "Las keys de las apps, las cuentas del equipo y la marca de cada empresa" },
  { id: "seguimiento", label: "Seguimiento", icon: <IconPulse size={20} />, sections: ["seguimiento", "logs"], tip: "Qué pasó en la plataforma y qué le pasa a cada cliente" },
];

export function Admin() {
  const p = usePlatform();
  const session = useSession();
  const [section, setSection] = useState<Section>("resumen");
  const [filter, setFilter] = useState<Filter>("todas");
  const [ticket, setTicket] = useState<string | undefined>();
  const [creating, setCreating] = useState(false);
  const support = useSupport();
  usePanelNav(
    "/admin",
    useCallback(({ s, f }: { s: string; f?: string }) => {
      if (s !== "resumen" && s !== "empresas" && s !== "oficina" && s !== "gestion" && s !== "keys" && s !== "usuarios" && s !== "logs" && s !== "seguimiento" && s !== "soporte" && s !== "conocimiento") s = "resumen";
      setTicket(s === "soporte" ? f : undefined);
      setFilter(s === "empresas" && (f === "pending" || f === "approved" || f === "rejected" || f === "suspended") ? f : "todas");
      setSection(s as Section);
    }, []),
  );
  // The secret of a key we just issued is shown once, wherever it was issued from.
  const [secret, setSecret] = useState<Secret | null>(null);
  const kstore = useKnowledge(p?.companies);

  if (!p) return null;
  const pending = p.companies.filter((c) => c.status === "pending");
  const askedBeta = betaRequests(kstore.st).filter((r) => p.companies.some((c) => c.id === r.companyId && c.status === "approved")).length;
  const go = (s: Section, f: Filter = "todas") => goToPanel({ s, f: f === "todas" ? undefined : f });

  return (
    <Shell
      title={{ resumen: "Hoy", empresas: "Empresas", oficina: "Oficina", gestion: "Gestión por empresa", keys: "Keys", usuarios: "Usuarios", seguimiento: "Seguimiento", soporte: "Soporte", logs: "Logs", conocimiento: "Contexto de marca" }[section]}
      hideTitle={section === "resumen"}
      subtitle="Administración"
      tour={session ? { id: `admin.${session.email}`, steps: ADMIN_TOUR } : undefined}
      active={section}
      experiences={ADMIN_EXPERIENCES}
      onNav={(id) => go(id as Section)}
      nav={[
        { id: "resumen", label: "Hoy", icon: <IconGrid size={19} />, tip: "Lo que necesita tu atención y cómo va la plataforma" },
        { id: "empresas", label: "Empresas", icon: <IconBuilding size={19} />, badge: pending.length || undefined, hot: pending.length > 0, tip: "Aprueba, suspende y revisa cada empresa" },
        { id: "oficina", label: "Oficina", bare: true, icon: <IconTeam size={19} />, tip: "Mira y administra la oficina de asistentes de cualquier empresa" },
        { id: "gestion", label: "Gestión", icon: <IconShield size={19} />, tip: "Equipo, Dots y avatares de cualquier empresa" },
        { id: "keys", label: "Keys", icon: <IconKey size={19} />, tip: "Emite y revoca las keys que conectan apps con Maker" },
        ...(REMOTE ? [
          { id: "usuarios", label: "Usuarios", icon: <IconShield size={19} />, tip: "Cuentas de la plataforma: crea usuarios del equipo, cambia contraseñas y desactiva accesos" },
        ] : []),
        { id: "soporte", label: "Soporte", icon: <IconMail size={19} />, badge: needsAttention(support.tickets, "super") || undefined, hot: needsAttention(support.tickets, "super") > 0, tip: "Solicitudes de ayuda de las empresas" },
        ...(REMOTE ? [
          { id: "seguimiento", label: "Seguimiento", icon: <IconChat size={19} />, tip: "Qué le pasa a cada cliente de cada empresa: lo que escribe y sus problemas de conexión" },
        ] : []),
        { id: "logs", label: "Logs", icon: <IconPulse size={19} />, tip: "Qué pasó en la plataforma y cada llamada que hacen las apps de las empresas" },
        { id: "conocimiento", label: "Contexto", icon: <IconSparkle size={19} />, badge: askedBeta || "Beta", hot: askedBeta > 0, tip: "Beta: las empresas enseñan a Maker su marca. Actívala por empresa" },
      ]}
    >
      {secret && <SecretBanner secret={secret.secret} label={secret.label} onDone={() => setSecret(null)} />}

      {section === "resumen" && (
        <Today p={p} go={go} onSecret={setSecret} />
      )}
      {section === "empresas" && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <FilterChips p={p} value={filter} onChange={(f) => go("empresas", f)} />
            </div>
            <button className="cbtn cbtn--primary glass-pill" onClick={() => setCreating(true)} data-tip="Crea una empresa ya aprobada, con su administrador" data-tip-pos="top" data-tip-align="end">
              Nueva empresa
            </button>
          </div>
          {creating && <NewCompany onClose={() => setCreating(false)} onSecret={setSecret} />}
          <Companies p={p} filter={filter} onSecret={setSecret} />
        </>
      )}
      {section === "oficina" && <AdminOffice p={p} actor={session?.email ?? "super"} />}
      {section === "gestion" && <AdminManage p={p} />}
      {section === "keys" && <Keys p={p} onSecret={setSecret} />}
      {section === "soporte" && <AdminSupport key={ticket ?? "all"} initialId={ticket} />}
      {section === "logs" && <Logs p={p} role="super" />}
      {section === "conocimiento" && <AdminKnowledge p={p} />}
      {section === "usuarios" && REMOTE && <Users />}
      {section === "seguimiento" && REMOTE && <Tracking companies={p.companies} />}
      <Copilot p={p} pending={pending.length} onSecret={setSecret} />
    </Shell>
  );
}

/* ---------- Per-company tools: the super admin opens any approved company ---------- */

function useCompanyPick(p: Platform) {
  const companies = p.companies.filter((c) => c.status === "approved");
  const [id, setId] = useState("");
  const current = companies.find((c) => c.id === id) ?? companies[0];
  const picker = current && (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <label htmlFor="admin-company" className="text-sm font-medium">
        Empresa
      </label>
      <select id="admin-company" className="input !h-9 !w-auto !py-1.5 !pr-12" value={current.id} onChange={(e) => setId(e.target.value)}>
        {companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
  return { current, picker };
}

function AdminOffice({ p, actor }: { p: Platform; actor: string }) {
  const { current, picker } = useCompanyPick(p);
  if (!current) return <p className="text-sm opacity-70">Todavía no hay empresas activas con oficina.</p>;
  return (
    <>
      <div className="px-6 pt-2 [&>div]:mb-0">{picker}</div>
      <Office key={current.id} companyId={current.id} companyName={current.name} actor={actor} />
    </>
  );
}

type Tool = "equipo" | "dots" | "avatares";

function AdminManage({ p }: { p: Platform }) {
  const { current, picker } = useCompanyPick(p);
  const [tool, setTool] = useState<Tool>("equipo");
  if (!current) return <p className="text-sm opacity-70">Todavía no hay empresas activas.</p>;
  return (
    <>
      {picker}
      <div className="mb-4">
        <Tabs<Tool>
          label="Qué gestionar"
          value={tool}
          onChange={setTool}
          tabs={[
            { id: "equipo", label: "Equipo y permisos" },
            { id: "dots", label: "Dots" },
            { id: "avatares", label: "Avatares" },
          ]}
        />
      </div>
      {/* keyed by company: what one company sees never carries over to another */}
      {tool === "equipo" && <Team key={current.id} company={current} />}
      {tool === "dots" && <Dots key={current.id} company={current} />}
      {tool === "avatares" && <Avatars key={current.id} companyId={current.id} />}
    </>
  );
}

/* ---------- New company: the super admin creates it, already approved ---------- */

function NewCompany({ onClose, onSecret }: { onClose: () => void; onSecret: (s: Secret) => void }) {
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [email, setEmail] = useState("");
  const [keyLabel, setKeyLabel] = useState("");
  const [error, setError] = useState("");
  return (
    <Sheet label="Nueva empresa" onClose={onClose}>
      <div className="sheet__head">
        <h2 className="sheet__title">Nueva empresa</h2>
        <p className="text-sm text-muted">Nace aprobada. Quien tenga el correo del administrador entra con él y administra su propio equipo, Dots y avatares.</p>
      </div>
      <form
        className="sheet__body"
        onSubmit={(e) => {
          e.preventDefault();
          const r = createCompanyBySuper({ name, domain, adminEmail: email, keyLabel });
          if (!r.ok) return setError(r.message);
          if (r.secret) onSecret(r.secret);
          onClose();
        }}
      >
        <Field label="Nombre de la empresa">{({ id }) => <input id={id} autoFocus className="input !py-2.5" maxLength={60} value={name} onChange={(e) => (setName(e.target.value), setError(""))} autoComplete="off" />}</Field>
        <Field label="Sitio web" hint="Sin https://, por ejemplo acme.com.">
          {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2.5" value={domain} onChange={(e) => (setDomain(e.target.value), setError(""))} autoCapitalize="none" spellCheck={false} />}
        </Field>
        <Field label="Correo del administrador">
          {({ id }) => <input id={id} type="email" className="input !py-2.5" value={email} onChange={(e) => (setEmail(e.target.value), setError(""))} autoCapitalize="none" spellCheck={false} />}
        </Field>
        <Field label="Primera key (opcional)" hint="Si escribes una etiqueta, emitimos una key y te la mostramos una sola vez.">
          {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2.5" maxLength={40} value={keyLabel} onChange={(e) => setKeyLabel(e.target.value)} placeholder="Producción" />}
        </Field>
        {error && (
          <p role="alert" className="text-sm text-[var(--danger,#e11d48)]">
            {error}
          </p>
        )}
        <div className="flex gap-3">
          <button type="submit" className="cbtn cbtn--primary glass-pill">
            Crear empresa
          </button>
          <button type="button" className="cbtn" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/* ---------- Overview: what needs you, and how the platform looks ---------- */


type Todo = { id: string; title: string; sub: string; tag: string; color: string; to: Section; filter: Filter; hint: string };

function todosOf(p: Platform): Todo[] {
  const out: Todo[] = [];
  for (const c of p.companies) {
    if (c.status === "pending") out.push({ id: `p-${c.id}`, title: `Revisar a ${c.name}`, sub: `Pidió acceso ${fmtAgo(c.createdAt)}`, tag: "Nueva", color: "#f59e0b", to: "empresas", filter: "pending", hint: "Abre la lista de empresas en revisión" });
  }
  for (const c of p.companies) {
    if (c.status !== "approved") continue;
    if (activeKeys(keysOf(p, c.id)).length === 0) out.push({ id: `k-${c.id}`, title: `${c.name} no tiene key`, sub: "No puede conectar su app todavía", tag: "Sin key", color: "#6366f1", to: "keys", filter: "todas", hint: "Ve a Keys para emitirle una" });
    else if (!c.byok) out.push({ id: `i-${c.id}`, title: `${c.name} no conectó su IA`, sub: "Aún sin proveedor de IA propio", tag: "Sin IA", color: "#94a3b8", to: "empresas", filter: "approved", hint: "Ve a la empresa; ella debe conectar su proveedor" });
  }
  return out.slice(0, 6);
}

function FilterChips({ p, value, onChange }: { p: Platform; value: Filter; onChange: (f: Filter) => void }) {
  const opts: { id: Filter; label: string }[] = [
    { id: "todas", label: "Todas" },
    { id: "pending", label: "En revisión" },
    { id: "approved", label: "Activas" },
    { id: "rejected", label: "Rechazadas" },
    { id: "suspended", label: "Suspendidas" },
  ];
  const n = (f: Filter) => (f === "todas" ? p.companies.length : p.companies.filter((c) => c.status === f).length);
  return (
    <div className="chips" role="group" aria-label="Filtrar empresas">
      {opts.map((o) => (
        <button key={o.id} className="chip2" data-on={value === o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label} <b>{n(o.id)}</b>
        </button>
      ))}
    </div>
  );
}

/* ---------- Maker as the admin's copilot ---------- */

type Msg = { id: number; who: "me" | "musk"; text: string; confirm?: Reply["confirm"] };

/* ---------- Hoy: Maker says what matters, you clear the queue ---------- */

const firstName = (email?: string) => {
  const w = (email ?? "").split("@")[0].split(/[._-]/)[0] ?? "";
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : "";
};
const greetingNow = () => {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
};

type QKind = "acceso" | "soporte" | "config" | "beta";
type QItem = { id: string; kind: QKind; initial: string; title: string; sub: string; when: string; action: string; run: () => void };

/** Open requests the team has to answer (the last word is the company's). */
const waitingOnUs = (t: Ticket) => t.status !== "resolved" && t.messages[t.messages.length - 1]?.from === "company";

function Today({ p, go, onSecret }: { p: Platform; go: (s: Section, f?: Filter) => void; onSecret: (s: Secret) => void }) {
  const session = useSession();
  const support = useSupport();
  const { st: kst } = useKnowledge(p.companies);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [tab, setTab] = useState<"todo" | QKind>("todo");
  const closeReview = useCallback(() => setReviewId(null), []);

  const pending = p.companies.filter((c) => c.status === "pending").sort((a, b) => a.createdAt - b.createdAt);
  const tickets = (support.tickets ?? []).filter(waitingOnUs).sort((a, b) => a.updatedAt - b.updatedAt);
  const reviewing = p.companies.find((c) => c.id === reviewId && c.status === "pending");
  const oldest = pending[0];

  const items: QItem[] = [
    ...pending.map<QItem>((c) => ({
      id: `p-${c.id}`,
      kind: "acceso",
      initial: c.name.charAt(0).toUpperCase(),
      title: `${c.name} pidió acceso`,
      sub: `${c.domain} · ${FREE_MAIL.test(c.adminEmail.split("@")[1] ?? "") ? "correo personal: revisa bien" : "correo de empresa"}`,
      when: fmtAgo(c.createdAt),
      action: "Revisar",
      run: () => setReviewId(c.id),
    })),
    ...tickets.map<QItem>((t) => ({
      id: `t-${t.id}`,
      kind: "soporte",
      initial: t.companyName.charAt(0).toUpperCase(),
      title: `${t.companyName}: ${t.subject}`,
      sub: `Soporte · ${CATEGORIES[t.category].label}`,
      when: fmtAgo(t.updatedAt),
      action: "Responder",
      run: () => goToPanel({ s: "soporte", f: t.id }),
    })),
    ...betaRequests(kst)
      .map((r) => ({ r, c: p.companies.find((x) => x.id === r.companyId && x.status === "approved") }))
      .filter((x): x is { r: { companyId: string; at: number }; c: Company } => !!x.c)
      .map<QItem>(({ r, c }) => ({
        id: `b-${c.id}`,
        kind: "beta",
        initial: c.name.charAt(0).toUpperCase(),
        title: `${c.name} pide la beta de Contexto`,
        sub: "Contexto de marca · aprender de su sitio, CRM y documentos",
        when: fmtAgo(r.at),
        action: "Activar",
        run: () => setBeta(c.id, true),
      })),
    ...platformAlerts(p)
      .filter((a) => a.id.startsWith("cap-"))
      .map<QItem>((a) => ({ id: a.id, kind: "config", initial: "!", title: a.title, sub: a.sub, when: "", action: "Ver", run: () => go("empresas") })),
    ...todosOf(p)
      .filter((t) => !t.id.startsWith("p-"))
      .map<QItem>((t) => ({
        id: t.id,
        kind: "config",
        initial: t.title.charAt(0).toUpperCase(),
        title: t.title,
        sub: t.sub,
        when: "",
        action: "Ver",
        run: () => go(t.to, t.filter),
      })),
  ];
  const shown = tab === "todo" ? items : items.filter((i) => i.kind === tab);
  const n = (k: QKind) => items.filter((i) => i.kind === k).length;

  // Maker's briefing: only facts from the platform, in one or two sentences
  const parts: React.ReactNode[] = [];
  if (oldest) {
    parts.push(
      pending.length === 1 ? (
        <span key="p">
          <b>{oldest.name}</b> espera tu visto bueno: pidió acceso {fmtAgo(oldest.createdAt)}.
        </span>
      ) : (
        <span key="p">
          {pending.length} empresas esperan tu visto bueno; <b>{oldest.name}</b> es la que más lleva ({fmtAgo(oldest.createdAt)}).
        </span>
      ),
    );
  }
  if (tickets.length) parts.push(<span key="t"> {tickets.length === 1 ? "Hay 1 solicitud de soporte" : `Hay ${tickets.length} solicitudes de soporte`} esperando respuesta.</span>);
  if (!parts.length) parts.push(<span key="ok">Todo al día: nadie espera por ti. Buen momento para revisar cómo usan Maker las empresas.</span>);

  const count = (s: CompanyStatus) => p.companies.filter((c) => c.status === s).length;
  const approved = p.companies.filter((c) => c.status === "approved");
  const DAY = 86_400_000;
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const from = startOfToday - (6 - i) * DAY;
    const label = new Intl.DateTimeFormat("es", { weekday: "short" }).format(from).replace(".", "").slice(0, 2);
    return { label: label.charAt(0).toUpperCase() + label.slice(1), n: p.log.filter((l) => l.at >= from && l.at < from + DAY).length };
  });
  const name = firstName(session?.email);
  const review = reviewTime(p);
  const funnel = activationFunnel(p);
  const risks = atRisk(p);

  return (
    <section className="today" aria-label="Hoy">
      <div className="today__hero today__hero--solo">
        <div>
          <p className="today__hello" role="heading" aria-level={2}>
            {greetingNow()}
            {name ? `, ${name}` : ""}.
          </p>
          <div className="brief">
            <span className="brief__orb">
              <Character state="idle" mood={items.length === 0 ? "happy" : "neutral"} size={48} interactive={false} />
            </span>
            <div className="min-w-0">
              <p className="brief__text">{parts}</p>
              <div className="brief__acts">
                {oldest && (
                  <button className="cbtn cbtn--primary glass-pill" onClick={() => setReviewId(oldest.id)}>
                    Revisar a {oldest.name}
                  </button>
                )}
                {!oldest && tickets[0] && (
                  <button className="cbtn cbtn--primary glass-pill" onClick={() => goToPanel({ s: "soporte", f: tickets[0].id })}>
                    Responder a {tickets[0].companyName}
                  </button>
                )}
                <button className="cbtn" onClick={() => onCopilotAsk()}>
                  Pregúntale a Maker
                </button>
              </div>
            </div>
          </div>
        </div>

      </div>

      <div className="kpis glass" data-tour="kpis">
        <div className="kpi" data-hot={pending.length > 0} data-tip="Empresas que pidieron acceso y esperan tu aprobación" data-tip-pos="bottom">
          <p className="tile__label">Por aprobar</p>
          <p className="tile__n">{fmtNum(pending.length)}</p>
          <p className="tile__hint">{oldest ? `la más antigua, ${fmtAgo(oldest.createdAt)}` : "Todo al día"}</p>
        </div>
        <div className="kpi" data-tip="Empresas aprobadas que ya pueden usar Maker" data-tip-pos="bottom">
          <p className="tile__label">Empresas activas</p>
          <p className="tile__n">{fmtNum(count("approved"))}</p>
          <p className="tile__hint">de {p.companies.length} registradas</p>
        </div>
        <div className="kpi" data-tip="Mediana entre que una empresa pide acceso y tú decides. Cuanto menos, menos se enfrían" data-tip-pos="bottom">
          <p className="tile__label">Tiempo de revisión</p>
          <p className="tile__n">{review.medianMs === null ? "—" : fmtSpan(review.medianMs)}</p>
          <p className="tile__hint">{review.decided === 0 ? "Aún sin decisiones" : `mediana de ${review.decided} ${review.decided === 1 ? "decisión" : "decisiones"}`}</p>
        </div>
        <div className="kpi" data-tip="Keys vigentes (no revocadas) entre todas las empresas" data-tip-pos="bottom" data-tip-align="end">
          <p className="tile__label">Keys activas</p>
          <p className="tile__n">{fmtNum(p.keys.filter((k) => !k.revokedAt).length)}</p>
          <p className="tile__hint">conectan apps</p>
        </div>
      </div>

      <div className="today__grid">
        <div className="wq glass" data-tour="todo">
          <div className="wq__head">
            <h2 className="wq__title">Para revisar</h2>
            <div className="qseg" role="group" aria-label="Filtrar la cola">
              {(
                [
                  ["todo", `Todo · ${items.length}`],
                  ["acceso", `Accesos · ${n("acceso")}`],
                  ["soporte", `Soporte · ${n("soporte")}`],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <div className="qempty">
              <Character state="idle" mood="happy" size={40} interactive={false} />
              <p>{tab === "todo" ? "Todo al día. Cuando alguien pida acceso o ayuda, aparecerá aquí." : "Nada por aquí. Buen trabajo."}</p>
            </div>
          ) : (
            <ul className="qlist">
              {shown.map((it) => (
                <li key={it.id}>
                  <button type="button" className="qrow" data-kind={it.kind} onClick={it.run}>
                    <span className="qrow__av" aria-hidden>
                      {it.initial}
                    </span>
                    <span className="qrow__t">
                      <b>{it.title}</b>
                      <small>{it.sub}</small>
                    </span>
                    <span className="qrow__when">{it.when}</span>
                    <span className="qrow__act">{it.action}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {shown.length > 0 && <p className="wq__end">Eso es todo por ahora.</p>}
        </div>

        <div className="today__side">
          <div className="card glass">
            <div className="tile__head">
              <h2 className="tile__title">Actividad</h2>
              <span className="text-xs text-subtle">últimos 7 días</span>
            </div>
            <Spark points={days.map((d) => d.n)} labels={days.map((d) => d.label)} label={`Eventos de la plataforma por día: ${days.map((d) => `${d.label} ${d.n}`).join(", ")}`} />
            <p className="card__note">
              {(() => {
                const total = days.reduce((a, d) => a + d.n, 0);
                return total === 1 ? "1 evento esta semana" : `${fmtNum(total)} eventos esta semana`;
              })()}
            </p>
          </div>
          <div className="card glass">
            <div className="tile__head">
              <h2 className="tile__title">Límite vs. tope</h2>
              <span className="text-xs text-subtle">req/min</span>
            </div>
            {approved.length === 0 ? (
              <p className="card__note">Aún no hay empresas activas.</p>
            ) : (
              <HBars
                items={approved.slice(0, 5).map((c) => {
                  const pct = Math.round((c.limits.rpm / Math.max(1, c.cap.rpm)) * 100);
                  return { label: c.name, pct, value: `${pct}%`, warn: pct >= 90, tip: `${c.name} eligió ${fmtNum(c.limits.rpm)} de ${fmtNum(c.cap.rpm)} req/min` };
                })}
              />
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-[18px] lg:grid-cols-3" data-tour="metrics">
        <div className="card glass">
          <div className="tile__head">
            <h2 className="tile__title">Activación</h2>
            <span className="text-xs text-subtle">de las que pidieron acceso</span>
          </div>
          {p.companies.length === 0 ? (
            <p className="card__note">Aún no hay solicitudes.</p>
          ) : (
            <>
              <HBars items={funnel.map((f) => ({ label: `${f.label} · ${f.n}`, pct: f.pct, value: `${f.pct}%`, tip: f.hint }))} />
              <p className="card__note">{funnelNote(funnel)}</p>
            </>
          )}
        </div>
        <div className="card glass">
          <div className="tile__head">
            <h2 className="tile__title">Consumo del mes</h2>
            <ExampleTag />
          </div>
          {approved.length === 0 ? (
            <p className="card__note">Aún no hay empresas activas.</p>
          ) : (
            <HBars
              items={approved.slice(0, 5).map((c) => {
                const u = exampleUsage(c);
                return { label: c.name, pct: Math.min(100, u.usedPct), value: `${u.usedPct}%`, warn: u.usedPct >= 80, tip: `${c.name}: ${fmtNum(u.tokens)} de ${fmtNum(c.limits.monthlyTokens)} tokens este mes` };
              })}
            />
          )}
          <p className="card__note">En naranja: usó más del 80% de su cupo.</p>
        </div>
        <div className="card glass">
          <div className="tile__head">
            <h2 className="tile__title">Cuentas a cuidar</h2>
            <ExampleTag />
          </div>
          {risks.length === 0 ? (
            <p className="card__note">Ninguna cuenta necesita atención. Buen momento para pedir opiniones.</p>
          ) : (
            <ul className="grid gap-2">
              {risks.map((r) => (
                <li key={r.c.id} className="flex min-w-0 items-start gap-3 text-sm">
                  <span className="qrow__av" aria-hidden>
                    {r.c.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <b className="block truncate">{r.c.name}</b>
                    <span className="block text-xs text-subtle">{r.reason}</span>
                    <span className="block text-xs">Siguiente paso: {r.next}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {reviewing && (
        <Sheet label={`Revisar a ${reviewing.name}`} onClose={closeReview}>
          <ReviewSheetBody
            c={reviewing}
            onClose={closeReview}
            onSecret={(x) => {
              onSecret(x);
              closeReview();
            }}
          />
        </Sheet>
      )}
    </section>
  );
}

const onCopilotAsk = () => openCopilotNow();

/** "3 h", "2 d": the span the way people say it. */
const fmtSpan = (ms: number) => {
  const h = ms / 3_600_000;
  return h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} d`;
};

/** The one thing worth reading in the funnel: where most companies stop. */
function funnelNote(f: ReturnType<typeof activationFunnel>) {
  let worst = 1;
  let drop = -1;
  for (let i = 1; i < f.length; i++) {
    const d = f[i - 1].n - f[i].n;
    if (d > drop) {
      drop = d;
      worst = i;
    }
  }
  return drop <= 0 ? "Nadie se queda en el camino por ahora." : `Donde más se quedan: entre «${f[worst - 1].label.toLowerCase()}» y «${f[worst].label.toLowerCase()}» (${drop}).`;
}

/** Usage numbers come from the backend; until then they are made up. Never show them without this label. */
function ExampleTag() {
  return (
    <span className="rounded-full border border-current/20 px-2 py-0.5 text-[11px] text-subtle" data-tip="Datos de ejemplo: el consumo real llegará con el backend" data-tip-pos="top">
      Ejemplo
    </span>
  );
}


/** The detail of a request, in the side sheet: Maker's read first, then the decision. */
function ReviewSheetBody({ c, onClose, onSecret }: { c: Company; onClose: () => void; onSecret: (s: Secret) => void }) {
  const [mode, setMode] = useState<"approve" | "reject">("approve");
  const [reason, setReason] = useState("");
  const corporate = !FREE_MAIL.test(c.adminEmail.split("@")[1] ?? "");
  const nameMatches = c.domain.toLowerCase().includes(c.name.toLowerCase().replace(/\s+/g, ""));
  const ok = corporate && nameMatches;
  const checks = [
    { ok: corporate, text: corporate ? "El admin usa un correo de la empresa" : "Usa un correo personal (Gmail, Outlook…)" },
    { ok: nameMatches, text: nameMatches ? "El dominio coincide con el nombre" : "El dominio no coincide con el nombre" },
    { ok: true, text: `Pidió acceso ${fmtAgo(c.createdAt)}` },
  ];

  return (
    <>
      <div className="sheet__head">
        <div className="flex items-center justify-between">
          <StatusPill status={c.status} />
          <button type="button" className="cpwin__x" aria-label="Cerrar" onClick={onClose}>
            <IconX size={16} />
          </button>
        </div>
        <div className="flex items-center gap-3.5">
          <span className="sheet__av" aria-hidden>
            {c.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h2 className="sheet__title">{c.name}</h2>
            <p className="text-sm text-muted">
              {c.domain} · {c.adminEmail}
            </p>
          </div>
        </div>
      </div>

      <div className="sheet__body">
        <div className="mread">
          <Character state="idle" mood={ok ? "happy" : "neutral"} size={36} interactive={false} />
          <div className="grid gap-2.5">
            <p className="text-[15px] leading-relaxed">{ok ? "Revisé la solicitud y todo se ve en orden. Puedes aprobarla con el tope inicial." : "Revisé la solicitud: hay algo que conviene mirar antes de aprobar."}</p>
            <ul className="mread__checks">
              {checks.map((k) => (
                <li key={k.text} data-ok={k.ok}>
                  <i aria-hidden />
                  {k.text}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <dl className="sheet__facts">
          <dt>Solicitó</dt>
          <dd>{fmtDate(c.createdAt)}</dd>
          <dt>Sitio web</dt>
          <dd>
            <a href={`https://${c.domain}`} target="_blank" rel="noreferrer" className="text-[var(--accent)] underline-offset-4 hover:underline">
              {c.domain}
            </a>
          </dd>
        </dl>

        {mode === "approve" ? (
          <>
            <ApproveSheet c={c} onSecret={onSecret} onCancel={onClose} />
            <button className="cbtn cbtn--danger justify-self-start" onClick={() => setMode("reject")}>
              Rechazar en su lugar
            </button>
          </>
        ) : (
          <div className="rise grid gap-2 rounded-2xl border border-line bg-[var(--glass-solid)] p-4">
            <Field label="Motivo del rechazo" hint="La empresa verá este mensaje, así que sé claro y amable.">
              {({ id, describedBy }) => (
                <textarea id={id} aria-describedby={describedBy} autoFocus rows={3} className="input !py-2.5 !text-[15px]" value={reason} onChange={(e) => setReason(e.target.value)} />
              )}
            </Field>
            <div className="flex gap-2">
              <button
                className="cbtn cbtn--danger"
                disabled={!reason.trim()}
                onClick={() => {
                  rejectCompany(c.id, reason);
                  onClose();
                }}
              >
                Rechazar a {c.name}
              </button>
              <button className="cbtn" onClick={() => setMode("approve")}>
                Volver
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function Copilot({ p, pending, onSecret }: { p: Platform; pending: number; onSecret: (s: Secret) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [mood, setMood] = useState<"neutral" | "happy">("neutral");
  const [focus, setFocus] = useState(false);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    return () => clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [msgs, busy]);

  useEffect(() => onCopilotOpen(() => setOpen(true)), []);

  const say = (m: Omit<Msg, "id">) => setMsgs((l) => [...l.slice(-5), { ...m, id: ++id.current }]);

  const send = (raw: string) => {
    const t = raw.trim();
    if (!t || busy) return;
    say({ who: "me", text: t });
    setText("");
    setBusy(true);
    setMood("neutral");
    // a short beat so it feels like Maker is reading, not a form
    timer.current = setTimeout(() => {
      const r = ask(t, p);
      say({ who: "musk", text: r.text, confirm: r.confirm });
      setMood(r.mood ?? "neutral");
      setBusy(false);
    }, 550);
  };

  const confirm = async (m: Msg) => {
    if (!m.confirm) return;
    setMsgs((l) => l.map((x) => (x.id === m.id ? { ...x, confirm: undefined } : x)));
    const r = await m.confirm.run();
    say({ who: "musk", text: r.text });
    if (r.secret) onSecret(r.secret);
    setMood(r.failed ? "neutral" : "happy");
  };

  const state: BotState = busy ? "thinking" : focus ? "listening" : "idle";
  const headline =
    pending > 0 ? `Tienes ${pending} ${pending === 1 ? "empresa esperando" : "empresas esperando"} tu visto bueno.` : "Todo al día. No hay nadie esperando.";

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      {!open && (
        <MuskFab
          badge={pending}
          nudge={pending > 0 ? `${pending === 1 ? "Hay 1 empresa esperando" : `Hay ${pending} empresas esperando`} tu visto bueno. ¿Te ayudo?` : undefined}
          nudgeKey={`admin.pending.${pending}`}
          tip={pending > 0 ? `Pregúntale a Maker · ${pending} por aprobar` : "Pregúntale a Maker"}
          state={state}
          mood={pending === 0 && msgs.length === 0 ? "happy" : mood}
          onOpen={() => setOpen(true)}
        />
      )}
      {open && (
        <section className="cpwin glass" role="dialog" aria-label="Chat con Maker">
          <header className="cpwin__head">
            <div className="cpwin__orb" aria-hidden>
              <Character state={state} mood={pending === 0 && msgs.length === 0 ? "happy" : mood} size={44} interactive={false} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-subtle">Maker · tu copiloto</p>
              <p className="cpwin__title">{headline}</p>
            </div>
            <button type="button" className="cpwin__x" aria-label="Cerrar el chat" data-tip="Cerrar" data-tip-pos="bottom" data-tip-align="end" onClick={() => setOpen(false)}>
              <IconX size={16} />
            </button>
          </header>

          <div className="cp__msgs" aria-live="polite">
            {msgs.length === 0 && !busy && <p className="cp__hint">Pídele algo con tus palabras o toca una sugerencia.</p>}
            {msgs.map((m) => (
              <div key={m.id} className="grid gap-2">
                <p className="msg" data-who={m.who}>
                  {m.text}
                </p>
                {m.confirm && (
                  <div className="flex gap-2">
                    <button className="cbtn cbtn--primary glass-pill" onClick={() => confirm(m)}>
                      {m.confirm.label}
                    </button>
                    <button className="cbtn" onClick={() => setMsgs((l) => l.map((x) => (x.id === m.id ? { ...x, confirm: undefined } : x)))}>
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <p className="msg flex items-center gap-1.5 text-muted" data-who="musk" role="status">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="sr-only">Maker está pensando</span>
              </p>
            )}
            <div ref={end} />
          </div>

          <div className="cpwin__sugg">
            {SUGGESTIONS.map((q) => (
              <button key={q} className="sugg" onClick={() => send(q)}>
                {q}
              </button>
            ))}
          </div>
          <form
            className="cmd glass"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
          >
            <input
              ref={inputRef}
              aria-label="Pregúntale a Maker"
              placeholder="Pregúntale a Maker o dale una orden…"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onFocus={() => setFocus(true)}
              onBlur={() => setFocus(false)}
              autoComplete="off"
            />
            <button type="submit" className="cbtn cbtn--primary glass-pill !h-10" disabled={!text.trim() || busy}>
              Enviar
            </button>
          </form>
        </section>
      )}
    </>,
    document.body,
  );
}

/* ---------- review a pending company: signals, then approve or reject ---------- */

function ReviewPanel({ c, onSecret, onCancel }: { c: Company; onSecret: (s: Secret) => void; onCancel: () => void }) {
  const [mode, setMode] = useState<"approve" | "reject">("approve");
  const [reason, setReason] = useState("");
  const corporate = !FREE_MAIL.test(c.adminEmail.split("@")[1] ?? "");
  const nameMatches = c.domain.toLowerCase().includes(c.name.toLowerCase().replace(/\s+/g, ""));

  return (
    <div className="rise grid gap-3">
      <div className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-sm">
        <span className="text-muted">{c.adminEmail}</span>
        <p className="check" data-ok={corporate} data-tip={corporate ? "El correo es de un dominio propio" : "Gmail, Outlook u otro correo gratuito: verifica que sea una empresa real"} data-tip-pos="top">
          <i /> {corporate ? "Correo de empresa" : "Correo personal"}
        </p>
        <p className="check" data-ok={nameMatches} data-tip="Comparamos el nombre que escribió con el dominio de su correo" data-tip-pos="top">
          <i /> {nameMatches ? "Dominio coincide con el nombre" : "Dominio no coincide con el nombre"}
        </p>
        <p className="check" data-ok>
          <i /> Pidió acceso {fmtAgo(c.createdAt)}
        </p>
      </div>
      {mode === "approve" ? (
        <>
          <ApproveSheet c={c} onSecret={onSecret} onCancel={onCancel} />
          <button className="cbtn cbtn--danger justify-self-start" onClick={() => setMode("reject")} data-tip="Le niegas el acceso; te pedimos un motivo" data-tip-pos="top">
            Rechazar en su lugar
          </button>
        </>
      ) : (
        <div className="rise grid gap-2 rounded-2xl border border-line bg-[var(--glass-solid)] p-4">
          <Field label="Motivo del rechazo" hint="La empresa verá este mensaje.">
            {({ id, describedBy }) => (
              <textarea id={id} aria-describedby={describedBy} autoFocus rows={2} className="input !py-2.5 !text-[15px]" value={reason} onChange={(e) => setReason(e.target.value)} />
            )}
          </Field>
          <div className="flex gap-2">
            <button className="cbtn cbtn--danger" disabled={!reason.trim()} onClick={() => rejectCompany(c.id, reason)}>
              Confirmar rechazo
            </button>
            <button className="cbtn" onClick={() => setMode("approve")}>
              Volver
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ApproveSheet({ c, onSecret, onCancel }: { c: Company; onSecret: (s: Secret) => void; onCancel: () => void }) {
  const [rpm, setRpm] = useState(String(c.cap.rpm));
  const [tokens, setTokens] = useState(String(c.cap.monthlyTokens));
  const [withKey, setWithKey] = useState(true);
  const [label, setLabel] = useState("Producción");
  const rpmN = Number(rpm);
  const tokN = Number(tokens);
  const valid = rpmN > 0 && tokN > 0 && (!withKey || !!label.trim());

  return (
    <div className="rise grid gap-4 rounded-2xl border border-line bg-[var(--glass-solid)] p-4">
      <p className="text-sm text-muted">
        Aprobar a <b className="text-fg">{c.name}</b> le abre la consola y el chat. Define lo que podrá usar.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Requests/min">
          {({ id }) => <input id={id} inputMode="numeric" className="input !py-2.5" value={rpm} onChange={(e) => setRpm(e.target.value.replace(/\D/g, ""))} />}
        </Field>
        <Field label="Tokens/mes">
          {({ id }) => <input id={id} inputMode="numeric" className="input !py-2.5" value={tokens} onChange={(e) => setTokens(e.target.value.replace(/\D/g, ""))} />}
        </Field>
      </div>
      <Switch checked={withKey} onChange={setWithKey} label="Emitir una key inicial" hint="La verás completa una sola vez para entregársela. Ella también podrá crear las suyas." />
      {withKey && (
        <Field label="Nombre de la key">
          {({ id }) => <input id={id} className="input !py-2.5" value={label} onChange={(e) => setLabel(e.target.value)} />}
        </Field>
      )}
      <div className="flex gap-2">
        <button
          className="cbtn cbtn--primary glass-pill"
          disabled={!valid}
          onClick={() => {
            void approveCompany(c.id, { cap: { rpm: rpmN, monthlyTokens: tokN }, keyLabel: withKey ? label : undefined }).then((r) => {
              if (r.secret) onSecret(r.secret);
            });
          }}
        >
          Aprobar {withKey ? "y emitir key" : ""}
        </button>
        <button className="cbtn" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/* ---------- companies as cards ---------- */

function Companies({ p, filter, onSecret }: { p: Platform; filter: Filter; onSecret: (s: Secret) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ id: string; kind: "suspend" | "approve"; from: CompanyStatus } | null>(null);
  const [reason, setReason] = useState("");
  // several at once: pick rows, then suspend, reactivate or raise the ceiling for all of them
  const [select, setSelect] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<"suspend" | null>(null);
  const [bulkReason, setBulkReason] = useState("");
  const [done, setDone] = useState("");
  const list = [...p.companies].filter((c) => filter === "todas" || c.status === filter).sort((a, b) => b.createdAt - a.createdAt);
  const picked = list.filter((c) => sel.has(c.id));
  const toggle = (id: string) => setSel((s0) => (s0.has(id) ? new Set([...s0].filter((x) => x !== id)) : new Set(s0).add(id)));
  const stopSelect = () => {
    setSelect(false);
    setSel(new Set());
    setBulk(null);
    setBulkReason("");
  };
  const runBulk = async (label: string, targets: Company[], fn: (c: Company) => Promise<boolean>) => {
    const res = await Promise.all(targets.map(fn));
    const n = res.filter(Boolean).length;
    setDone(`${label}: ${n} de ${picked.length} ${picked.length === 1 ? "empresa" : "empresas"}${n < picked.length ? " (las demás no aplican a su estado)" : ""}.`);
    stopSelect();
  };
  // a sheet belongs to the company state it was opened in: close it once that state changed
  const askedCompany = asking && p.companies.find((c) => c.id === asking.id);
  if (asking && askedCompany && askedCompany.status !== asking.from) setAsking(null);

  return (
    <section aria-label="Empresas" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2" style={{ marginBottom: -6 }}>
        <p className="text-sm text-subtle" role="status" aria-live="polite">
          {done}
        </p>
        <button
          className="cbtn !h-9 !px-4 !text-sm"
          aria-pressed={select}
          onClick={() => (select ? stopSelect() : (setSelect(true), setDone("")))}
          data-tip={select ? "Salir de la selección" : "Elige varias empresas para suspenderlas, reactivarlas o subir su tope de una vez"}
          data-tip-pos="top"
          data-tip-align="end"
        >
          {select ? "Cancelar selección" : "Seleccionar varias"}
        </button>
      </div>
      <div className="ctable" role="table" aria-label="Empresas" data-select={select || undefined}>
        <div className="ctable__head" role="row">
          <span role="columnheader">Empresa</span>
          <span role="columnheader">Estado</span>
          <span role="columnheader" data-tip="Keys activas de la empresa" data-tip-pos="top">
            Keys
          </span>
          <span role="columnheader" data-tip="Proveedor de IA que conectó la empresa" data-tip-pos="top">
            IA
          </span>
          <span role="columnheader" data-tip="Límite elegido por la empresa frente al tope que fijas tú" data-tip-pos="top">
            Límite / tope
          </span>
          <span role="columnheader">Desde</span>
          <span role="columnheader" className="sr-only">
            Acciones
          </span>
        </div>
        {list.length === 0 && <p className="ctable__empty">No hay empresas en este estado.</p>}
        {list.map((c) => {
          const ks = activeKeys(keysOf(p, c.id)).length;
          const used = Math.min(100, Math.round((c.limits.rpm / c.cap.rpm) * 100));
          const expanded = open === c.id;
          const action =
            c.status === "pending"
              ? { label: "Revisar", tip: "Revisa los datos y aprueba la empresa", primary: true, run: () => setAsking({ id: c.id, kind: "approve", from: c.status }) }
              : c.status === "approved"
                ? { label: "Suspender", tip: "Bloquea el acceso de la empresa (te pedimos un motivo)", primary: false, run: () => setAsking({ id: c.id, kind: "suspend", from: c.status }) }
                : c.status === "rejected"
                  ? { label: "Aprobar", tip: "Aprueba aunque antes se rechazó", primary: false, run: () => setAsking({ id: c.id, kind: "approve", from: c.status }) }
                  : { label: "Reactivar", tip: "Devuelve el acceso a la empresa", primary: false, run: () => reactivateCompany(c.id) };
          return (
            <div key={c.id} className="crow-wrap" data-open={expanded} role="rowgroup">
              {select && (
                <label className="crow__sel" data-tip={`Elegir a ${c.name}`} data-tip-pos="right">
                  <input type="checkbox" checked={sel.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Elegir a ${c.name}`} />
                </label>
              )}
              <div className="crow" role="row">
                <button className="crow__who" onClick={() => setOpen(expanded ? null : c.id)} aria-expanded={expanded} aria-controls={`co-${c.id}`} data-tip="Ver detalle de la empresa" data-tip-pos="top">
                  <span className="blob" style={{ ["--h" as string]: hue(c.name) }}>
                    {c.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{c.name}</span>
                    <span className="block truncate text-[13px] text-muted">{c.domain}</span>
                  </span>
                </button>
                <span className="crow__status" role="cell">
                  <StatusPill status={c.status} />
                </span>
                <span className="crow__num" role="cell" data-label="Keys">
                  {ks}
                </span>
                <span className="crow__ia" role="cell" data-label="IA">
                  {c.byok ? PROVIDERS[c.byok.provider].label : "—"}
                </span>
                <span className="crow__limit" role="cell" data-tip={`Eligió ${fmtNum(c.limits.rpm)} de ${fmtNum(c.cap.rpm)} req/min`} data-tip-pos="top">
                  <span className="meter" role="img" aria-label={`Usa ${used}% de su tope`}>
                    <i style={{ width: `${used}%` }} />
                  </span>
                  <b>{used}%</b>
                </span>
                <span className="crow__date" role="cell" data-label="Desde">
                  {fmtShort(c.createdAt)}
                </span>
                <span className="crow__act" role="cell">
                  <button className={`cbtn ${action.primary ? "cbtn--primary glass-pill" : ""} !h-9 !px-4 !text-sm`} onClick={action.run} data-tip={action.tip} data-tip-pos="top" data-tip-align="end">
                    {action.label}
                  </button>
                  <button className="crow__more" onClick={() => setOpen(expanded ? null : c.id)} aria-label={expanded ? "Cerrar detalle" : "Ver detalle"} data-tip={expanded ? "Cerrar detalle" : "Ver detalle"} data-tip-pos="top" data-tip-align="end">
                    <IconChevron size={18} />
                  </button>
                </span>
              </div>

              {asking?.id === c.id && asking.kind === "approve" && (
                <div className="crow__panel">
                  {c.status === "pending" ? (
                    <ReviewPanel c={c} onSecret={onSecret} onCancel={() => setAsking(null)} />
                  ) : (
                    <ApproveSheet c={c} onSecret={onSecret} onCancel={() => setAsking(null)} />
                  )}
                </div>
              )}

              {asking?.id === c.id && asking.kind === "suspend" && (
                <div className="crow__panel">
                  <div className="rise grid gap-2 rounded-2xl border border-line bg-[var(--glass-solid)] p-4">
                    <Field label="Motivo de la suspensión" hint="La empresa verá este mensaje.">
                      {({ id, describedBy }) => (
                        <textarea id={id} aria-describedby={describedBy} autoFocus rows={2} className="input !py-2.5 !text-[15px]" value={reason} onChange={(e) => setReason(e.target.value)} />
                      )}
                    </Field>
                    <div className="flex gap-2">
                      <button
                        className="cbtn cbtn--danger"
                        disabled={!reason.trim()}
                        onClick={() => {
                          void suspendCompany(c.id, reason).then((ok) => {
                            if (!ok) return;
                            setAsking(null);
                            setReason("");
                          });
                        }}
                      >
                        Confirmar suspensión
                      </button>
                      <button className="cbtn" onClick={() => setAsking(null)}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {expanded && (
                <div className="crow__panel">
                  <CompanyDetail id={`co-${c.id}`} c={c} p={p} onSecret={onSecret} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {select && (
        <div className="bulkbar glass" role="region" aria-label="Acciones sobre las empresas elegidas">
          {bulk === "suspend" ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <input className="input !h-9 min-w-0 flex-1 !py-1.5 !text-sm" autoFocus placeholder="Motivo: las empresas lo verán" aria-label="Motivo de la suspensión" value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} />
              <button
                className="cbtn cbtn--danger !h-9 !px-4 !text-sm"
                disabled={!bulkReason.trim()}
                onClick={() => void runBulk("Suspendidas", picked.filter((c) => c.status === "approved"), (c) => suspendCompany(c.id, bulkReason))}
              >
                Suspender {picked.filter((c) => c.status === "approved").length}
              </button>
              <button className="cbtn !h-9 !px-4 !text-sm" onClick={() => setBulk(null)}>
                Atrás
              </button>
            </div>
          ) : (
            <>
              <b className="text-sm">{picked.length === 0 ? "Elige empresas de la lista" : `${picked.length} ${picked.length === 1 ? "elegida" : "elegidas"}`}</b>
              <div className="flex flex-wrap gap-2">
                <button className="cbtn !h-9 !px-4 !text-sm" disabled={!picked.some((c) => c.status === "approved")} onClick={() => setBulk("suspend")}>
                  Suspender
                </button>
                <button className="cbtn !h-9 !px-4 !text-sm" disabled={!picked.some((c) => c.status === "suspended")} onClick={() => void runBulk("Reactivadas", picked.filter((c) => c.status === "suspended"), (c) => reactivateCompany(c.id))}>
                  Reactivar
                </button>
                <button
                  className="cbtn !h-9 !px-4 !text-sm"
                  disabled={!picked.some((c) => c.status === "approved")}
                  data-tip="Sube un 50% el tope de req/min y de tokens de cada empresa elegida"
                  data-tip-pos="top"
                  onClick={() =>
                    void runBulk("Tope subido", picked.filter((c) => c.status === "approved"), (c) =>
                      setCap(c.id, { rpm: Math.ceil(c.cap.rpm * 1.5), monthlyTokens: Math.ceil(c.cap.monthlyTokens * 1.5) }),
                    )
                  }
                >
                  Subir tope 50%
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function CompanyDetail({ id, c, p, onSecret }: { id: string; c: Company; p: Platform; onSecret: (s: Secret) => void }) {
  const ks = keysOf(p, c.id);
  const [rpm, setRpm] = useState(String(c.cap.rpm));
  const [tokens, setTokens] = useState(String(c.cap.monthlyTokens));
  const [label, setLabel] = useState("");
  const rpmN = Number(rpm);
  const tokN = Number(tokens);
  const capValid = Number.isInteger(rpmN) && rpmN > 0 && Number.isInteger(tokN) && tokN > 0;
  const capChanged = rpmN !== c.cap.rpm || tokN !== c.cap.monthlyTokens;

  return (
    <div id={id} className="rise grid gap-5 rounded-2xl border border-line bg-[var(--glass-solid)] p-4 sm:p-5 lg:grid-cols-2">
      <div className="grid content-start gap-5">
        <section aria-label="Datos de la empresa">
        <p className="mb-3 text-sm font-medium">Datos de {c.name}</p>
        <dl className="grid grid-cols-[8.5rem_1fr] gap-x-5 gap-y-2.5 text-sm">
          <dt className="text-subtle">Dominio</dt>
          <dd>{c.domain}</dd>
          <dt className="text-subtle">Proveedor de IA</dt>
          <dd>{c.byok ? `${PROVIDERS[c.byok.provider].label} · ${c.byok.model} · ••••${c.byok.last4}` : "Sin conectar"}</dd>
          <dt className="text-subtle">Límite elegido</dt>
          <dd>
            {fmtNum(c.limits.rpm)} req/min · {fmtNum(c.limits.monthlyTokens)} tokens/mes
          </dd>
          {c.reason && (
            <>
              <dt className="text-subtle">Motivo</dt>
              <dd>{c.reason}</dd>
            </>
          )}
        </dl>
        </section>

        <section aria-label="Tope de uso">
          <p className="mb-3 text-sm font-medium">Tope que puede usar</p>
          <div className="grid grid-cols-2 items-end gap-3">
            <Field label="Requests por minuto">
              {({ id: i }) => <input id={i} inputMode="numeric" className="input !h-11 !py-0" value={rpm} onChange={(e) => setRpm(e.target.value.replace(/\D/g, ""))} />}
            </Field>
            <Field label="Tokens por mes">
              {({ id: i }) => <input id={i} inputMode="numeric" className="input !h-11 !py-0" value={tokens} onChange={(e) => setTokens(e.target.value.replace(/\D/g, ""))} />}
            </Field>
          </div>
          <button className="cbtn mt-3 !h-11" disabled={!capValid || !capChanged} onClick={() => setCap(c.id, { rpm: rpmN, monthlyTokens: tokN })}>
            Guardar tope
          </button>
        </section>
      </div>

      <section aria-label="Keys">
        <p className="mb-3 text-sm font-medium">Keys de {c.name}</p>
        {ks.length === 0 && <p className="text-sm text-muted">Todavía no tiene keys.</p>}
        {ks.map((k) => (
          <KeyLine key={k.id} k={k} />
        ))}
        {c.status === "approved" && (
          <form
            className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center"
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
            <input aria-label="Nombre de la nueva key" placeholder="Nombre de la key" className="input !h-11 !py-0 flex-1" value={label} onChange={(e) => setLabel(e.target.value)} />
            <button className="cbtn cbtn--primary glass-pill !h-11" type="submit" disabled={!label.trim()}>
              Emitir key
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

/* ---------- keys ---------- */

function KeyLine({ k }: { k: Platform["keys"][number] }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-2.5 first:border-0">
      <div className="min-w-0">
        <p className="truncate text-[15px] font-medium">{k.label}</p>
        <p className="secret text-[13px] text-muted">
          {k.prefix}…{k.last4}
        </p>
      </div>
      {k.revokedAt ? (
        <span className="pill" data-s="revoked">
          Revocada
        </span>
      ) : sure ? (
        <span className="flex items-center gap-2 text-sm">
          ¿Revocar?
          <button className="cbtn cbtn--danger !h-8" onClick={() => revokeKey(k.id)}>
            Sí
          </button>
          <button className="cbtn !h-8" onClick={() => setSure(false)}>
            No
          </button>
        </span>
      ) : (
        <DangerBtn className="!h-8" onClick={() => setSure(true)}>
          Revocar
        </DangerBtn>
      )}
    </div>
  );
}

function Keys({ p, onSecret }: { p: Platform; onSecret: (s: Secret) => void }) {
  const approved = p.companies.filter((c) => c.status === "approved");
  const [companyId, setCompanyId] = useState("");
  const [label, setLabel] = useState("");
  const chosen = companyId || approved[0]?.id || "";
  const name = (id: string) => p.companies.find((c) => c.id === id)?.name ?? "—";

  return (
    <section className="glass panel" aria-label="Keys">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (!chosen || !label.trim()) return;
          void createKey(chosen, label).then((r) => {
            if (!r) return;
            onSecret({ secret: r.secret, label: r.key.label });
            setLabel("");
          });
        }}
      >
        <Field label="Empresa">
          {({ id }) => (
            <select id={id} className="input !py-2.5" value={chosen} onChange={(e) => setCompanyId(e.target.value)}>
              {approved.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Nombre de la key">
          {({ id }) => <input id={id} className="input !py-2.5" placeholder="Producción" value={label} onChange={(e) => setLabel(e.target.value)} />}
        </Field>
        <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={!chosen || !label.trim()}>
          Emitir key
        </button>
      </form>

      <div className="mt-5">
        {p.keys.length === 0 && <p className="py-8 text-center text-sm text-muted">Aún no hay keys.</p>}
        {p.keys.map((k) => (
          <div key={k.id} className="row row--key">
            <div className="min-w-0">
              <p className="truncate font-medium">{name(k.companyId)}</p>
              <p className="truncate text-sm text-muted">{k.label}</p>
            </div>
            <div className="min-w-0">
              <p className="secret text-[13.5px]">
                {k.prefix}…{k.last4}
              </p>
              <p className="text-sm text-muted">
                {k.createdBy === "super" ? "Emitida por ti" : "Creada por la empresa"} · {fmtDate(k.createdAt)}
              </p>
            </div>
            {k.revokedAt ? (
              <span className="pill" data-s="revoked">
                Revocada
              </span>
            ) : (
              <span className="pill" data-s="approved">
                Activa
              </span>
            )}
            <RevokeButton id={k.id} disabled={!!k.revokedAt} />
          </div>
        ))}
      </div>
    </section>
  );
}

function RevokeButton({ id, disabled }: { id: string; disabled: boolean }) {
  const [sure, setSure] = useState(false);
  if (disabled) return <span />;
  return sure ? (
    <span className="flex items-center gap-2 text-sm">
      ¿Revocar?
      <button className="cbtn cbtn--danger !h-8" onClick={() => revokeKey(id)}>
        Sí
      </button>
      <button className="cbtn !h-8" onClick={() => setSure(false)}>
        No
      </button>
    </span>
  ) : (
    <DangerBtn className="!h-8" onClick={() => setSure(true)}>
      Revocar
    </DangerBtn>
  );
}

/* ---------- activity ---------- */
