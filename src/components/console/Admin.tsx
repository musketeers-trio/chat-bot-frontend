"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { goToPanel, usePanelNav } from "@/lib/panel-nav";
import { ask, SUGGESTIONS, type Reply } from "@/lib/admin-agent";
import {
  activeKeys,
  approveCompany,
  createKey,
  keysOf,
  PROVIDERS,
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
import { IconBuilding, IconChat, IconChevron, IconGrid, IconKey, IconMail, IconPulse, IconShield, IconX } from "../icons";
import { Donut, DotWeek, VBars } from "./charts";
import { Tracking } from "./Tracking";
import { Users } from "./Users";
import { useSession } from "@/lib/auth";
import { MuskFab } from "./MuskFab";
import { AdminSupport } from "./Support";
import { needsAttention, useSupport } from "@/lib/support";
import { Shell } from "./Shell";
import { Field, fmtAgo, fmtDate, fmtNum, fmtShort, SecretBanner, StatusPill, Switch } from "./ui";

type Section = "resumen" | "empresas" | "keys" | "usuarios" | "actividad" | "seguimiento" | "soporte";
type Filter = "todas" | CompanyStatus;
type Secret = { secret: string; label: string };

const ADMIN_TOUR = [
  { title: "Bienvenido a Administración", body: "Te muestro en 30 segundos cómo funciona el panel. Puedes saltarlo cuando quieras." },
  { target: ['[data-tour="nav"]'], title: "Secciones", body: "Resumen, Empresas, Keys y Actividad. El número te avisa cuando algo espera por ti." },
  { target: ['[data-tour="copilot"]'], title: "Musk, tu copiloto", body: "Escríbele con tus palabras: “¿qué hay pendiente?” o “aprueba a Nubex”. Antes de actuar te pide confirmación." },
  { target: ['[data-tour="kpis"]'], title: "Los números clave", body: "Empresas por aprobar, activas y keys vigentes. El punto naranja significa que algo te espera." },
  { target: ['[data-tour="todo"]'], title: "Por hacer", body: "Tus pendientes en orden. Toca uno y te llevo directo a resolverlo." },
  { target: ['[data-tour="tools"]'], title: "Volver al chat", body: "Este botón azul te lleva siempre de vuelta al chat con Musk. También sirve tocar el logo." },
  { target: ['[data-tour="help"]'], title: "¿Te perdiste?", body: "Toca aquí y te repito este recorrido cuando quieras." },
];


const FREE_MAIL = /^(gmail|hotmail|outlook|yahoo|icloud|live|proton|protonmail)\./i;
const hue = (s: string) => `${(Array.from(s).reduce((a, c) => a + c.charCodeAt(0), 0) * 37) % 360}deg`;

export function Admin() {
  const p = usePlatform();
  const session = useSession();
  const [section, setSection] = useState<Section>("resumen");
  const [filter, setFilter] = useState<Filter>("todas");
  const [ticket, setTicket] = useState<string | undefined>();
  const support = useSupport();
  usePanelNav(
    "/admin",
    useCallback(({ s, f }: { s: string; f?: string }) => {
      if (s !== "resumen" && s !== "empresas" && s !== "keys" && s !== "usuarios" && s !== "actividad" && s !== "seguimiento" && s !== "soporte") s = "resumen";
      setTicket(s === "soporte" ? f : undefined);
      setFilter(s === "empresas" && (f === "pending" || f === "approved" || f === "rejected" || f === "suspended") ? f : "todas");
      setSection(s as Section);
    }, []),
  );
  // The secret of a key we just issued is shown once, wherever it was issued from.
  const [secret, setSecret] = useState<Secret | null>(null);

  if (!p) return null;
  const pending = p.companies.filter((c) => c.status === "pending");
  const go = (s: Section, f: Filter = "todas") => goToPanel({ s, f: f === "todas" ? undefined : f });

  return (
    <Shell
      title={{ resumen: "Plataforma", empresas: "Empresas", keys: "Keys", usuarios: "Usuarios", actividad: "Actividad", seguimiento: "Seguimiento", soporte: "Soporte" }[section]}
      subtitle="Administración"
      tour={session ? { id: `admin.${session.email}`, steps: ADMIN_TOUR } : undefined}
      active={section}
      onNav={(id) => go(id)}
      nav={[
        { id: "resumen", label: "Resumen", icon: <IconGrid size={19} />, tip: "Lo que necesita tu atención y cómo va la plataforma" },
        { id: "empresas", label: "Empresas", icon: <IconBuilding size={19} />, badge: pending.length || undefined, hot: pending.length > 0, tip: "Aprueba, suspende y revisa cada empresa" },
        { id: "keys", label: "Keys", icon: <IconKey size={19} />, tip: "Emite y revoca las keys que conectan apps con Musk" },
        { id: "usuarios", label: "Usuarios", icon: <IconShield size={19} />, tip: "Cuentas de la plataforma: crea usuarios del equipo, cambia contraseñas y desactiva accesos" },
        { id: "soporte", label: "Soporte", icon: <IconMail size={19} />, badge: needsAttention(support.tickets, "super") || undefined, hot: needsAttention(support.tickets, "super") > 0, tip: "Solicitudes de ayuda de las empresas" },
        { id: "seguimiento", label: "Seguimiento", icon: <IconChat size={19} />, tip: "Qué le pasa a cada cliente de cada empresa: lo que escribe y sus problemas de conexión" },
        { id: "actividad", label: "Actividad", icon: <IconPulse size={19} />, tip: "Historial de todo lo que pasó en la plataforma" },
      ]}
    >
      {secret && <SecretBanner secret={secret.secret} label={secret.label} onDone={() => setSecret(null)} />}

      {section === "resumen" && (
        <Overview p={p} pending={pending.length} go={go} />
      )}
      {section === "empresas" && (
        <>
          <FilterChips p={p} value={filter} onChange={(f) => go("empresas", f)} />
          <Companies p={p} filter={filter} onSecret={setSecret} />
        </>
      )}
      {section === "keys" && <Keys p={p} onSecret={setSecret} />}
      {section === "usuarios" && <Users />}
      {section === "actividad" && <Activity p={p} />}
      {section === "seguimiento" && <Tracking companies={p.companies} />}
      {section === "soporte" && <AdminSupport key={ticket ?? "all"} initialId={ticket} />}
      <Copilot p={p} pending={pending.length} onSecret={setSecret} />
    </Shell>
  );
}

/* ---------- Overview: what needs you, and how the platform looks ---------- */

const STATUS_COLOR: Record<CompanyStatus, string> = { approved: "#10b981", pending: "#f59e0b", rejected: "var(--danger)", suspended: "#94a3b8" };
const STATUS_NAME: Record<CompanyStatus, string> = { approved: "Activas", pending: "En revisión", rejected: "Rechazadas", suspended: "Suspendidas" };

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

function Overview({ p, pending, go }: { p: Platform; pending: number; go: (s: Section, f?: Filter) => void }) {
  const count = (s: CompanyStatus) => p.companies.filter((c) => c.status === s).length;
  const segs = (Object.keys(STATUS_NAME) as CompanyStatus[]).map((s) => ({ label: STATUS_NAME[s], value: count(s), color: STATUS_COLOR[s] }));
  const approved = p.companies.filter((c) => c.status === "approved");
  const bars = approved.slice(0, 6).map((c) => ({ label: c.name, pct: Math.round((c.limits.rpm / c.cap.rpm) * 100), value: `${Math.round((c.limits.rpm / c.cap.rpm) * 100)}%`, tip: `${c.name} eligió ${fmtNum(c.limits.rpm)} de ${fmtNum(c.cap.rpm)} req/min` }));
  const todos = todosOf(p);

  // events per day, last 7 days (real log)
  const DAY = 86_400_000;
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const from = startOfToday - (6 - i) * DAY;
    const label = new Intl.DateTimeFormat("es", { weekday: "short" }).format(from).replace(".", "").slice(0, 2);
    return { label: label.charAt(0).toUpperCase() + label.slice(1), n: p.log.filter((l) => l.at >= from && l.at < from + DAY).length };
  });

  return (
    <section className="ov" aria-label="Resumen de la plataforma">
      <div className="kpis glass" data-tour="kpis">
        <div className="kpi" data-hot={pending > 0} data-tip="Empresas que pidieron acceso y esperan tu aprobación" data-tip-pos="bottom">
          <p className="tile__label">Por aprobar</p>
          <p className="tile__n">{fmtNum(pending)}</p>
          <p className="tile__hint">{pending === 0 ? "Todo al día" : pending === 1 ? "empresa espera tu visto bueno" : "empresas esperan tu visto bueno"}</p>
        </div>
        <div className="kpi" data-tip="Empresas aprobadas que ya pueden usar Musk" data-tip-pos="bottom">
          <p className="tile__label">Empresas activas</p>
          <p className="tile__n">{fmtNum(count("approved"))}</p>
          <p className="tile__hint">de {p.companies.length} registradas</p>
        </div>
        <div className="kpi" data-tip="Keys vigentes (no revocadas) entre todas las empresas" data-tip-pos="bottom">
          <p className="tile__label">Keys activas</p>
          <p className="tile__n">{fmtNum(p.keys.filter((k) => !k.revokedAt).length)}</p>
          <p className="tile__hint">conectan apps con Musk</p>
        </div>
      </div>

      <div className="ovbox glass">
        <div className="pane pane--wide" data-tour="todo">
          <div className="tile__head">
            <h2 className="tile__title">Por hacer</h2>
            <span className="text-xs text-subtle">{todos.length === 0 ? "" : `${todos.length} pendientes`}</span>
          </div>
          {todos.length === 0 ? (
            <p className="py-6 text-sm text-muted">Todo al día. Nada requiere tu atención.</p>
          ) : (
            <div className="todo">
              {todos.map((t) => (
                <button key={t.id} className="todo__item" onClick={() => go(t.to, t.filter)} data-tip={t.hint} data-tip-pos="top">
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
            <h2 className="tile__title">Empresas</h2>
            <span className="text-xs text-subtle">por estado</span>
          </div>
          <Donut segments={segs} centerN={p.companies.length} centerLabel="registradas" />
        </div>
      </div>

      <div className="ovbox glass">
        <div className="pane pane--wide">
          <div className="tile__head">
            <h2 className="tile__title">Límite vs. tope</h2>
            <span className="text-xs text-subtle" data-tip="Qué parte del tope de Musk eligió cada empresa para sus req/min" data-tip-pos="top" data-tip-align="end">
              por empresa activa
            </span>
          </div>
          {bars.length === 0 ? <p className="py-6 text-sm text-muted">Aún no hay empresas activas.</p> : <VBars items={bars} />}
        </div>

        <div className="pane">
          <div className="tile__head">
            <h2 className="tile__title">Actividad</h2>
            <span className="text-xs text-subtle">últimos 7 días</span>
          </div>
          <DotWeek days={days} />
        </div>
      </div>
    </section>
  );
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

/* ---------- Musk as the admin's copilot ---------- */

type Msg = { id: number; who: "me" | "musk"; text: string; confirm?: Reply["confirm"] };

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

  const say = (m: Omit<Msg, "id">) => setMsgs((l) => [...l.slice(-5), { ...m, id: ++id.current }]);

  const send = (raw: string) => {
    const t = raw.trim();
    if (!t || busy) return;
    say({ who: "me", text: t });
    setText("");
    setBusy(true);
    setMood("neutral");
    // a short beat so it feels like Musk is reading, not a form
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
          tip={pending > 0 ? `Pregúntale a Musk · ${pending} por aprobar` : "Pregúntale a Musk"}
          state={state}
          mood={pending === 0 && msgs.length === 0 ? "happy" : mood}
          onOpen={() => setOpen(true)}
        />
      )}
      {open && (
        <section className="cpwin glass" role="dialog" aria-label="Chat con Musk">
          <header className="cpwin__head">
            <div className="cpwin__orb" aria-hidden>
              <Character state={state} mood={pending === 0 && msgs.length === 0 ? "happy" : mood} size={44} interactive={false} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-subtle">Musk · tu copiloto</p>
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
                <span className="sr-only">Musk está pensando</span>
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
              aria-label="Pregúntale a Musk"
              placeholder="Pregúntale a Musk o dale una orden…"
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
  const list = [...p.companies].filter((c) => filter === "todas" || c.status === filter).sort((a, b) => b.createdAt - a.createdAt);
  // a sheet belongs to the company state it was opened in: close it once that state changed
  const askedCompany = asking && p.companies.find((c) => c.id === asking.id);
  if (asking && askedCompany && askedCompany.status !== asking.from) setAsking(null);

  return (
    <section aria-label="Empresas" className="grid gap-4">
      <div className="ctable" role="table" aria-label="Empresas">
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
        <button className="cbtn !h-8" onClick={() => setSure(true)}>
          Revocar
        </button>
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
    <button className="cbtn !h-8" onClick={() => setSure(true)}>
      Revocar
    </button>
  );
}

/* ---------- activity ---------- */

function Activity({ p }: { p: Platform }) {
  return (
    <section className="glass panel" aria-label="Actividad">
      {p.log.length === 0 && <p className="py-8 text-center text-sm text-muted">Sin actividad todavía.</p>}
      <ul>
        {p.log.map((l) => (
          <li key={l.id} className="flex items-baseline justify-between gap-4 border-t border-line py-3 first:border-0">
            <span className="text-[15px]">{l.text}</span>
            <time className="shrink-0 text-sm text-subtle" dateTime={new Date(l.at).toISOString()}>
              {fmtAgo(l.at)}
            </time>
          </li>
        ))}
      </ul>
    </section>
  );
}
