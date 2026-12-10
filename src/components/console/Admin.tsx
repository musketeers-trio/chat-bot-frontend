"use client";

import { useEffect, useRef, useState } from "react";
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
  type Platform,
} from "@/lib/platform";
import { Character, type BotState } from "../character/Character";
import { Field, fmtAgo, fmtDate, fmtNum, fmtShort, SecretBanner, StatusPill, Switch, Tabs } from "./ui";
import { Shell } from "./Shell";

type Section = "empresas" | "keys" | "actividad";
type Secret = { secret: string; label: string };

const FREE_MAIL = /^(gmail|hotmail|outlook|yahoo|icloud|live|proton|protonmail)\./i;
const hue = (s: string) => `${(Array.from(s).reduce((a, c) => a + c.charCodeAt(0), 0) * 37) % 360}deg`;

export function Admin() {
  const p = usePlatform();
  const [section, setSection] = useState<Section>("empresas");
  // The secret of a key we just issued is shown once, wherever it was issued from.
  const [secret, setSecret] = useState<Secret | null>(null);

  if (!p) return null;
  const pending = p.companies.filter((c) => c.status === "pending");

  return (
    <Shell title="Plataforma" subtitle="Super admin" links={[{ href: "/", label: "Chat" }]}>
      <Copilot p={p} pending={pending.length} onSecret={setSecret} />

      {secret && <SecretBanner secret={secret.secret} label={secret.label} onDone={() => setSecret(null)} />}

      <Queue list={pending} onSecret={setSecret} />

      <Tabs
        label="Secciones"
        value={section}
        onChange={setSection}
        tabs={[
          { id: "empresas", label: "Empresas", badge: pending.length > 0 ? `${pending.length} por aprobar` : p.companies.length, hot: pending.length > 0 },
          { id: "keys", label: "Keys", badge: activeKeys(p.keys).length },
          { id: "actividad", label: "Actividad", badge: p.log.length > 99 ? "99+" : p.log.length },
        ]}
      />
      {section === "empresas" && <Companies p={p} onSecret={setSecret} />}
      {section === "keys" && <Keys p={p} onSecret={setSecret} />}
      {section === "actividad" && <Activity p={p} />}
    </Shell>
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

  const confirm = (m: Msg) => {
    if (!m.confirm) return;
    const r = m.confirm.run();
    setMsgs((l) => l.map((x) => (x.id === m.id ? { ...x, confirm: undefined } : x)));
    say({ who: "musk", text: r.text });
    if (r.secret) onSecret(r.secret);
    setMood("happy");
  };

  const state: BotState = busy ? "thinking" : focus ? "listening" : "idle";
  const headline =
    pending > 0 ? `Tienes ${pending} ${pending === 1 ? "empresa esperando" : "empresas esperando"} tu visto bueno.` : "Todo al día. No hay nadie esperando.";

  return (
    <section className="hero glass rise" aria-label="Musk, tu copiloto">
      <div className="hero__orb" aria-hidden>
        <Character state={state} mood={pending === 0 && msgs.length === 0 ? "happy" : mood} size={132} interactive={false} />
      </div>
      <div className="hero__body">
        <p className="text-sm text-subtle">Musk · tu copiloto</p>
        <h2 className="hero__title mt-1">{headline}</h2>

        {msgs.length > 0 && (
          <div className="mt-4 grid max-h-[240px] gap-2 overflow-y-auto pr-1" aria-live="polite">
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
        )}

        <form
          className="cmd glass mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <input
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
        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} className="sugg" onClick={() => send(s)}>
              {s}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- review queue: one big card per company ---------- */

function Queue({ list, onSecret }: { list: Company[]; onSecret: (s: Secret) => void }) {
  if (list.length === 0) return null;
  return (
    <section aria-label="Por revisar" className="grid gap-3">
      <h2 className="text-lg font-semibold">Por revisar</h2>
      <div className="queue">
        {list.map((c) => (
          <QueueCard key={c.id} c={c} onSecret={onSecret} />
        ))}
      </div>
    </section>
  );
}

function QueueCard({ c, onSecret }: { c: Company; onSecret: (s: Secret) => void }) {
  const [mode, setMode] = useState<"idle" | "reject" | "approve">("idle");
  const [reason, setReason] = useState("");
  const corporate = !FREE_MAIL.test(c.adminEmail.split("@")[1] ?? "");
  const nameMatches = c.domain.toLowerCase().includes(c.name.toLowerCase().replace(/\s+/g, ""));

  return (
    <article className="qcard glass rise">
      <div className="relative flex items-center gap-4">
        <span className="blob" style={{ ["--h" as string]: hue(c.name) }}>
          {c.name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-xl font-semibold tracking-tight">{c.name}</h3>
          <p className="truncate text-sm text-muted">{c.adminEmail}</p>
        </div>
      </div>
      <div className="relative grid gap-2">
        <p className="check" data-ok={corporate}>
          <i /> {corporate ? "Correo de empresa" : "Correo personal, no corporativo"}
        </p>
        <p className="check" data-ok={nameMatches}>
          <i /> {nameMatches ? "El dominio coincide con el nombre" : "El dominio no coincide con el nombre"}
        </p>
        <p className="check" data-ok>
          <i /> Pidió acceso {fmtAgo(c.createdAt)}
        </p>
      </div>
      {mode === "approve" ? (
        <div className="relative">
          <ApproveSheet c={c} onSecret={onSecret} onCancel={() => setMode("idle")} />
        </div>
      ) : mode === "reject" ? (
        <div className="relative grid gap-2">
          <Field label="Motivo del rechazo" hint="La empresa verá este mensaje.">
            {({ id, describedBy }) => (
              <textarea id={id} aria-describedby={describedBy} autoFocus rows={2} className="input !py-2.5 !text-[15px]" value={reason} onChange={(e) => setReason(e.target.value)} />
            )}
          </Field>
          <div className="flex gap-2">
            <button className="cbtn cbtn--danger" disabled={!reason.trim()} onClick={() => rejectCompany(c.id, reason)}>
              Confirmar rechazo
            </button>
            <button className="cbtn" onClick={() => setMode("idle")}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="relative mt-auto flex gap-2">
          <button className="cbtn cbtn--primary glass-pill flex-1 !h-11" onClick={() => setMode("approve")}>
            Revisar y aprobar
          </button>
          <button className="cbtn cbtn--danger !h-11" onClick={() => setMode("reject")}>
            Rechazar
          </button>
        </div>
      )}
    </article>
  );
}

/* ---------- approval: set the ceiling and, if you want, issue the first key ---------- */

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
            const r = approveCompany(c.id, { cap: { rpm: rpmN, monthlyTokens: tokN }, keyLabel: withKey ? label : undefined });
            if (r) onSecret(r);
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

function Companies({ p, onSecret }: { p: Platform; onSecret: (s: Secret) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ id: string; kind: "suspend" | "approve" } | null>(null);
  const [reason, setReason] = useState("");
  const list = [...p.companies].sort((a, b) => b.createdAt - a.createdAt);
  // a sheet belongs to the company state it was opened in: close it once that state changed
  const askedCompany = asking && p.companies.find((c) => c.id === asking.id);
  if (asking && askedCompany && ((asking.kind === "approve" && askedCompany.status === "approved") || (asking.kind === "suspend" && askedCompany.status === "suspended"))) setAsking(null);

  return (
    <section aria-label="Empresas" className="grid gap-4">
      <div className="cgrid">
        {list.map((c) => {
          const ks = activeKeys(keysOf(p, c.id)).length;
          const used = Math.min(100, Math.round((c.limits.rpm / c.cap.rpm) * 100));
          const expanded = open === c.id;
          return (
            <div key={c.id} className={`ccard glass ${expanded ? "col-span-full" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <button className="flex min-w-0 items-center gap-3 text-left" onClick={() => setOpen(expanded ? null : c.id)} aria-expanded={expanded} aria-controls={`co-${c.id}`}>
                  <span className="blob !size-11 !text-base" style={{ ["--h" as string]: hue(c.name) }}>
                    {c.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[17px] font-semibold">{c.name}</span>
                    <span className="block truncate text-sm text-muted">{c.domain}</span>
                  </span>
                </button>
                <StatusPill status={c.status} />
              </div>

              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-subtle">Keys</dt>
                  <dd className="font-medium">{ks}</dd>
                </div>
                <div>
                  <dt className="text-subtle">IA</dt>
                  <dd className="truncate font-medium">{c.byok ? PROVIDERS[c.byok.provider].label : "—"}</dd>
                </div>
                <div>
                  <dt className="text-subtle">Desde</dt>
                  <dd className="font-medium whitespace-nowrap">{fmtShort(c.createdAt)}</dd>
                </div>
              </dl>

              <div>
                <div className="mb-1.5 flex justify-between text-xs text-subtle">
                  <span>Límite elegido vs. tope</span>
                  <span>{used}%</span>
                </div>
                <div className="meter" role="img" aria-label={`Usa ${used}% de su tope`}>
                  <i style={{ width: `${used}%` }} />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {c.status === "pending" && (
                  <button className="cbtn cbtn--primary glass-pill" onClick={() => setAsking({ id: c.id, kind: "approve" })}>
                    Revisar y aprobar
                  </button>
                )}
                {c.status === "approved" && (
                  <button className="cbtn" onClick={() => setAsking({ id: c.id, kind: "suspend" })}>
                    Suspender
                  </button>
                )}
                {c.status === "rejected" && (
                  <button className="cbtn" onClick={() => setAsking({ id: c.id, kind: "approve" })}>
                    Aprobar de todos modos
                  </button>
                )}
                {c.status === "suspended" && (
                  <button className="cbtn" onClick={() => reactivateCompany(c.id)}>
                    Reactivar
                  </button>
                )}
                <button className="cbtn" onClick={() => setOpen(expanded ? null : c.id)}>
                  {expanded ? "Cerrar" : "Ver detalle"}
                </button>
              </div>

              {asking?.id === c.id && asking.kind === "approve" && <ApproveSheet c={c} onSecret={onSecret} onCancel={() => setAsking(null)} />}

              {asking?.id === c.id && asking.kind === "suspend" && (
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
                        suspendCompany(c.id, reason);
                        setAsking(null);
                        setReason("");
                      }}
                    >
                      Confirmar suspensión
                    </button>
                    <button className="cbtn" onClick={() => setAsking(null)}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {expanded && <CompanyDetail id={`co-${c.id}`} c={c} p={p} onSecret={onSecret} />}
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
      <div className="grid content-start gap-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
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

        <div>
          <p className="mb-2 text-sm font-medium">Tope que puede usar</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Requests por minuto">
              {({ id: i }) => <input id={i} inputMode="numeric" className="input !py-2.5" value={rpm} onChange={(e) => setRpm(e.target.value.replace(/\D/g, ""))} />}
            </Field>
            <Field label="Tokens por mes">
              {({ id: i }) => <input id={i} inputMode="numeric" className="input !py-2.5" value={tokens} onChange={(e) => setTokens(e.target.value.replace(/\D/g, ""))} />}
            </Field>
          </div>
          <button className="cbtn mt-3" disabled={!capValid || !capChanged} onClick={() => setCap(c.id, { rpm: rpmN, monthlyTokens: tokN })}>
            Guardar tope
          </button>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Keys de {c.name}</p>
        {ks.length === 0 && <p className="text-sm text-muted">Todavía no tiene keys.</p>}
        {ks.map((k) => (
          <KeyLine key={k.id} k={k} by="super" />
        ))}
        {c.status === "approved" && (
          <form
            className="mt-3 flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!label.trim()) return;
              const r = createKey(c.id, label, "super");
              onSecret({ secret: r.secret, label: r.key.label });
              setLabel("");
            }}
          >
            <input aria-label="Nombre de la nueva key" placeholder="Nombre de la key" className="input !py-2.5 flex-1" value={label} onChange={(e) => setLabel(e.target.value)} />
            <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={!label.trim()}>
              Emitir key
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/* ---------- keys ---------- */

function KeyLine({ k, by }: { k: Platform["keys"][number]; by: "super" | "company" }) {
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
          <button className="cbtn cbtn--danger !h-8" onClick={() => revokeKey(k.id, by)}>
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
          const r = createKey(chosen, label, "super");
          onSecret({ secret: r.secret, label: r.key.label });
          setLabel("");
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
      <button className="cbtn cbtn--danger !h-8" onClick={() => revokeKey(id, "super")}>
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
