"use client";

import { useEffect, useRef, useState } from "react";
import {
  CATEGORIES,
  createTicket,
  markTicketRead,
  replyTicket,
  resolveTicket,
  TICKET_STATUS,
  useSupport,
  type Ticket,
  type TicketCategory,
  type TicketStatus,
} from "@/lib/support";
import { IconChevron } from "../icons";
import { Field, fmtAgo } from "./ui";

type Role = "super" | "company";

function StatusTag({ s }: { s: TicketStatus }) {
  return (
    <span className="pill" data-s={s}>
      {TICKET_STATUS[s]}
    </span>
  );
}

function Row({ t, role, active, onOpen }: { t: Ticket; role: Role; active: boolean; onOpen: () => void }) {
  const last = t.messages[t.messages.length - 1];
  return (
    <button className="tk" data-active={active} data-unread={t.unread} onClick={onOpen}>
      <span className="tk__dot" aria-hidden />
      <span className="tk__t">
        <b>{t.subject}</b>
        <small>
          {role === "super" ? `${t.companyName} · ` : ""}
          {CATEGORIES[t.category].label} · {fmtAgo(t.updatedAt)}
        </small>
        {last && <small className="tk__last">{last.from === "team" ? "Equipo de Maker: " : role === "super" ? "" : "Tú: "}{last.text}</small>}
      </span>
      <StatusTag s={t.status} />
      <IconChevron size={16} />
    </button>
  );
}

/** One conversation: messages, a reply box, and a way to close it. Text is always shown as text, never as HTML. */
function Thread({ t, role, onBack }: { t: Ticket; role: Role; onBack: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const readFor = useRef("");

  useEffect(() => {
    // opening a conversation with news marks it as read (once per message count)
    const key = `${t.id}:${t.messages.length}`;
    if (t.unread && readFor.current !== key) {
      readFor.current = key;
      void markTicketRead(t.id);
    }
  }, [t.id, t.unread, t.messages.length]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [t.id, t.messages.length]);

  const mine = role === "super" ? "team" : "company";
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true);
    setErr("");
    const r = await replyTicket(t.id, v);
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setText("");
  };

  return (
    <div className="thread">
      <header className="thread__head">
        <button type="button" className="thread__back cbtn" onClick={onBack} aria-label="Volver a la lista">
          <IconChevron size={16} style={{ transform: "rotate(180deg)" }} />
          <span className="ml-1 text-[13px]">Solicitudes</span>
        </button>
        <div className="min-w-0 flex-1">
          <h3 className="thread__title">{t.subject}</h3>
          <p className="text-xs text-subtle">
            {role === "super" ? `${t.companyName} · ` : ""}
            {CATEGORIES[t.category].label} · abierto {fmtAgo(t.createdAt)}
          </p>
        </div>
        <StatusTag s={t.status} />
      </header>

      {role === "super" && (
        <p className="thread__ctx" aria-label="Estado de la empresa al escribir">
          <span data-ok={t.context.status === "approved"}>{t.context.status === "approved" ? "Cuenta activa" : `Cuenta: ${t.context.status || "sin dato"}`}</span>
          <span data-ok={t.context.hasKey}>{t.context.hasKey ? "Con key" : "Sin key"}</span>
          <span data-ok={t.context.hasAi}>{t.context.hasAi ? "IA conectada" : "Sin IA"}</span>
        </p>
      )}

      <div className="thread__msgs" aria-live="polite">
        {t.messages.map((m) => (
          <div key={m.id} className="thread__m" data-mine={m.from === mine}>
            <p className="msg" data-who={m.from === mine ? "me" : "musk"}>
              {m.text}
            </p>
            <small className="text-subtle">
              {m.from === "team" ? "Equipo de Maker" : role === "super" ? t.companyName : "Tú"} · {fmtAgo(m.at)}
            </small>
          </div>
        ))}
        <div ref={end} />
      </div>

      {t.status === "resolved" && <p className="thread__note">Marcada como resuelta. Si escribes de nuevo, se vuelve a abrir.</p>}

      <form className="thread__form" onSubmit={send}>
        <textarea
          aria-label="Escribe tu mensaje"
          rows={2}
          maxLength={2000}
          className="input !py-2.5 !text-[15px]"
          placeholder={role === "super" ? "Responde a la empresa…" : "Escribe tu mensaje…"}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {err && (
          <p role="alert" className="text-[13px] text-danger">
            {err}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="cbtn cbtn--primary glass-pill" disabled={!text.trim() || busy}>
            {busy ? "Enviando…" : "Enviar"}
          </button>
          {t.status !== "resolved" && (
            <button type="button" className="cbtn" onClick={() => void resolveTicket(t.id)} data-tip={role === "super" ? "Ya está atendido" : "Ya no necesito ayuda con esto"} data-tip-pos="top">
              Marcar como resuelto
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function Unavailable() {
  return (
    <section className="glass panel" aria-label="Soporte">
      <h2 className="text-lg font-semibold">Soporte aún no está disponible</h2>
      <p className="mt-1 text-sm text-muted">Estamos terminando de conectarlo. Mientras tanto, escríbele directamente al equipo de Maker.</p>
    </section>
  );
}

function Loading() {
  return (
    <section className="glass panel" aria-label="Soporte" aria-busy>
      <p className="text-sm text-muted">Cargando…</p>
    </section>
  );
}

function EmptyThread({ role }: { role: Role }) {
  return (
    <section className="sup__thread glass panel grid place-items-center text-center" aria-label="Conversación">
      <p className="max-w-xs text-sm text-muted">{role === "super" ? "Elige una solicitud para leerla y responder." : "Elige una solicitud para ver la conversación, o crea una nueva."}</p>
    </section>
  );
}

/* ---------- company: ask for help and follow the answers ---------- */

export function CompanySupport({ initialId }: { initialId?: string }) {
  const { tickets, unavailable } = useSupport();
  const [picked, setPicked] = useState<string | null>(initialId ?? null);
  const [category, setCategory] = useState<TicketCategory>("ia");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  if (unavailable) return <Unavailable />;
  if (!tickets) return <Loading />;
  const sel = tickets.find((t) => t.id === picked) ?? null;
  const subjectT = subject.trim();
  const valid = subjectT.length >= 3 && subjectT.length <= 80 && message.trim().length >= 10;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setErr("");
    const r = await createTicket({ category, subject, message });
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setSubject("");
    setMessage("");
    setPicked(r.data.id);
  };

  return (
    <div className="sup" data-open={!!sel}>
      <div className="sup__list">
        <section className="glass panel" aria-label="Nueva solicitud">
          <h2 className="text-lg font-semibold">¿Necesitas ayuda?</h2>
          <p className="mt-1 text-sm text-muted">Cuéntanos qué pasa. Ya vemos el estado de tu cuenta, así que no hace falta que lo expliques.</p>
          <form className="mt-4 grid gap-4" onSubmit={submit}>
            <div role="group" aria-label="Tipo de problema" className="flex flex-wrap gap-2">
              {(Object.keys(CATEGORIES) as TicketCategory[]).map((k) => (
                <button key={k} type="button" className="chip2" data-on={category === k} aria-pressed={category === k} data-tip={CATEGORIES[k].hint} data-tip-pos="top" onClick={() => setCategory(k)}>
                  {CATEGORIES[k].label}
                </button>
              ))}
            </div>
            <Field label="Asunto">
              {({ id, describedBy }) => (
                <input id={id} aria-describedby={describedBy} className="input !py-2.5" maxLength={80} placeholder="Ej.: Mi key da error 401" value={subject} onChange={(e) => setSubject(e.target.value)} />
              )}
            </Field>
            <Field label="¿Qué pasa?" hint="Incluye qué intentabas hacer y qué mensaje viste. Mínimo 10 caracteres.">
              {({ id, describedBy }) => (
                <textarea id={id} aria-describedby={describedBy} rows={4} maxLength={2000} className="input !py-2.5 !text-[15px]" value={message} onChange={(e) => setMessage(e.target.value)} />
              )}
            </Field>
            {err && (
              <p role="alert" className="text-[13px] text-danger">
                {err}
              </p>
            )}
            <div>
              <button type="submit" className="cbtn cbtn--primary glass-pill" disabled={!valid || busy}>
                {busy ? "Enviando…" : "Enviar solicitud"}
              </button>
            </div>
          </form>
        </section>

        <section className="glass panel" aria-label="Tus solicitudes">
          <h2 className="text-lg font-semibold">Tus solicitudes</h2>
          {tickets.length === 0 ? (
            <p className="py-4 text-sm text-muted">Aún no has escrito al equipo.</p>
          ) : (
            <div className="tks mt-2">
              {tickets.map((t) => (
                <Row key={t.id} t={t} role="company" active={t.id === picked} onOpen={() => setPicked(t.id)} />
              ))}
            </div>
          )}
        </section>
      </div>

      {sel ? (
        <section className="sup__thread glass panel" aria-label="Conversación">
          <Thread key={sel.id} t={sel} role="company" onBack={() => setPicked(null)} />
        </section>
      ) : (
        <EmptyThread role="company" />
      )}
    </div>
  );
}

/* ---------- the Maker team: inbox ---------- */

type Filter = "pendientes" | "respondidos" | "resueltos" | "todos";

export function AdminSupport({ initialId }: { initialId?: string }) {
  const { tickets, unavailable } = useSupport();
  const [picked, setPicked] = useState<string | null>(initialId ?? null);
  const [filter, setFilter] = useState<Filter>("pendientes");

  if (unavailable) return <Unavailable />;
  if (!tickets) return <Loading />;
  const count = (f: Filter) => tickets.filter((t) => match(t, f)).length;
  const shown = tickets.filter((t) => match(t, filter));
  const sel = tickets.find((t) => t.id === picked) ?? null;
  const chips: { id: Filter; label: string }[] = [
    { id: "pendientes", label: "Por responder" },
    { id: "respondidos", label: "Respondidos" },
    { id: "resueltos", label: "Resueltos" },
    { id: "todos", label: "Todos" },
  ];

  return (
    <div className="sup" data-open={!!sel}>
      <div className="sup__list">
        <section className="glass panel" aria-label="Solicitudes de soporte">
          <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar solicitudes">
            {chips.map((c) => (
              <button key={c.id} className="chip2" data-on={filter === c.id} aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
                {c.label} <b>{count(c.id)}</b>
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="py-6 text-sm text-muted">{filter === "pendientes" ? "Nadie está esperando respuesta." : "No hay solicitudes aquí."}</p>
          ) : (
            <div className="tks mt-2">
              {shown.map((t) => (
                <Row key={t.id} t={t} role="super" active={t.id === picked} onOpen={() => setPicked(t.id)} />
              ))}
            </div>
          )}
        </section>
      </div>

      {sel ? (
        <section className="sup__thread glass panel" aria-label="Conversación">
          <Thread key={sel.id} t={sel} role="super" onBack={() => setPicked(null)} />
        </section>
      ) : (
        <EmptyThread role="super" />
      )}
    </div>
  );
}

const match = (t: Ticket, f: Filter) =>
  f === "todos" ? true : f === "pendientes" ? t.status === "open" : f === "respondidos" ? t.status === "answered" : t.status === "resolved";
