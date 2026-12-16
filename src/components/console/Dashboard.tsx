"use client";

import type { ReactNode } from "react";
import { openCopilot } from "@/lib/copilot";
import { activeKeys, ackCompany, keysOf, PROVIDERS, type Company, type Platform } from "@/lib/platform";
import { requestBeta, SOURCE_KINDS, type CompanyKnowledge } from "@/lib/knowledge";
import { useDots, MAX_DOTS } from "@/lib/dots";
import { useAvatars, MAX_AVATARS } from "@/lib/avatars";
import { useTeam } from "@/lib/team";
import { useOffice } from "@/lib/assistants";
import { needsAttention, useSupport } from "@/lib/support";
import { Character } from "../character/Character";
import { IconBulb, IconCheck, IconChat, IconChevron, IconGrid, IconSparkle, IconTeam, IconX } from "../icons";
import { fmtNum } from "./ui";

type Go = (s: "keys" | "ia" | "reglas" | "conocimiento" | "chat" | "dots" | "avatares" | "equipo" | "oficina" | "soporte") => void;

const pct = (a: number, b: number) => Math.min(100, Math.round((a / Math.max(1, b)) * 100));
const greet = (email: string) => (email.split("@")[0] || "").replace(/[._-]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());

/** Company home: where things stand, what to do next, and a way into each part of the product. */
export function Dashboard({ c, p, kn, go }: { c: Company; p: Platform; kn: CompanyKnowledge; go: Go }) {
  const dots = useDots(c.id);
  const avatars = useAvatars(c.id);
  const team = useTeam(c.id);
  const office = useOffice(c.id, c.adminEmail);
  const support = useSupport();

  const keys = keysOf(p, c.id);
  const hasKey = activeKeys(keys).length > 0;
  const hasAi = !!c.byok;
  const hasRules = c.rules.onlyMyBusiness || c.rules.noPrices || c.rules.handoff || c.rules.hidePersonalData || !!c.rules.extra;
  const hasBrand = !!kn.profile;
  const issued = keys.filter((k) => k.createdBy === "super" && !k.revokedAt);
  const live = hasKey && hasAi;

  const steps: { id: string; label: string; hint: string; done: boolean; to: Parameters<Go>[0] }[] = [
    { id: "k", label: "Crear tu key", hint: "Conecta tu app con Maker", done: hasKey, to: "keys" },
    { id: "i", label: "Conectar tu IA", hint: "Tu proveedor, sin intermediarios", done: hasAi, to: "ia" },
    { id: "r", label: "Definir tus reglas", hint: "Qué puede y qué no puede decir", done: hasRules, to: "reglas" },
    { id: "b", label: "Enseñarle tu marca", hint: kn.enabled ? "Beta" : kn.requestedAt ? "Beta pedida" : "Pide la beta", done: hasBrand, to: "conocimiento" },
  ];
  const doneN = steps.filter((s) => s.done).length;
  const nextStep = steps.find((s) => !s.done && s.id !== "b");
  const open = needsAttention(support.tickets, "company");
  const activeDots = dots.filter((d) => d.active).length;
  const members = team.length;
  const who = c.name.includes("@") ? greet(c.adminEmail) : c.name;

  const message = !hasKey
    ? "Para empezar, crea tu primera key: es lo que conecta tu app conmigo."
    : !hasAi
      ? "Ya casi: conecta tu proveedor de IA y salgo en vivo para tus clientes."
      : !hasRules
        ? "Estoy en vivo. Define tus reglas para que sepa qué puedo decir y qué no."
        : `Estoy en vivo y atendiendo por ${c.name.includes("@") ? "ustedes" : c.name}.`;

  const stats: { id: Parameters<Go>[0]; icon: ReactNode; label: string; value: string; sub: string; empty?: boolean }[] = [
    { id: "dots", icon: <IconChat size={18} />, label: "Dots", value: String(activeDots), sub: dots.length === 0 ? "Crea tu primer Dot" : `activos de ${dots.length} (máx. ${MAX_DOTS})`, empty: dots.length === 0 },
    { id: "avatares", icon: <IconBulb size={18} />, label: "Avatares", value: String(avatars.length), sub: avatars.length === 0 ? "Elige la cara de tus Dots" : `de ${MAX_AVATARS} posibles`, empty: avatars.length === 0 },
    { id: "equipo", icon: <IconTeam size={18} />, label: "Equipo", value: String(members + 1), sub: members === 0 ? "Solo tú. Invita a alguien" : `${members + 1 === 1 ? "persona" : "personas"} con acceso`, empty: members === 0 },
    { id: "oficina", icon: <IconGrid size={18} />, label: "Asistentes", value: String(office.list.length), sub: office.list.length === 0 ? "Contrata el primero" : `de ${office.capacity} puestos`, empty: office.list.length === 0 },
  ];

  return (
    <div className="dash">
      <header className="dash__head">
        <div className="dash__hello">
          <span className="dash__orb" aria-hidden>
            <Character state="idle" mood={live && hasRules ? "happy" : "neutral"} size={52} interactive={false} />
          </span>
          <div className="min-w-0">
            <h2 className="dash__title">{c.name.includes("@") ? `Hola, ${who}.` : `Hola, equipo ${who}.`}</h2>
            <p className="dash__msg">{message}</p>
          </div>
        </div>
        <div className="dash__acts" data-tour="connection">
          {nextStep ? (
            <button type="button" className="cbtn cbtn--primary glass-pill" onClick={() => go(nextStep.to)}>
              {nextStep.label}
            </button>
          ) : (
            <button type="button" className="cbtn cbtn--primary glass-pill" onClick={() => go("chat")}>
              Hablar con Maker
            </button>
          )}
          <button type="button" className="cbtn" onClick={() => openCopilot()}>
            Pregúntale a Maker
          </button>
        </div>
      </header>

      {c.notice && (
        <div className="notice rise" role="status">
          <span className="notice__icon" aria-hidden>
            <IconCheck size={16} />
          </span>
          <div className="notice__text">
            <b>{c.notice === "approved" ? "¡Fuiste aprobado!" : "Tu cuenta está activa otra vez."}</b>{" "}
            <span>
              Tu tope: {fmtNum(c.cap.rpm)} req/min y {fmtNum(c.cap.monthlyTokens)} tokens/mes.
              {issued.length > 0 && ` El equipo de Maker te emitió ${issued.length === 1 ? "la key" : "las keys"} ${issued.map((k) => `«${k.label}» (…${k.last4})`).join(", ")}; te la entregan aparte.`}
            </span>
          </div>
          <button className="notice__close" onClick={() => ackCompany(c.id)} aria-label="Entendido, cerrar aviso" data-tip="Entendido" data-tip-pos="top" data-tip-align="end">
            <IconX size={16} />
          </button>
        </div>
      )}

      <section className="dash__card dash__setup" data-tour="steps" aria-label="Puesta en marcha">
        <div className="dash__cardhead">
          <h3>Puesta en marcha</h3>
          <span className="dash__count">{doneN === steps.length ? "Todo listo" : `${doneN} de ${steps.length}`}</span>
        </div>
        <div className="dash__bar" aria-hidden>
          {steps.map((s) => (
            <i key={s.id} data-on={s.done || undefined} />
          ))}
        </div>
        <ol className="dash__steps">
          {steps.map((s, i) => (
            <li key={s.id} data-done={s.done || undefined} data-next={nextStep?.id === s.id || undefined}>
              <button type="button" onClick={() => go(s.to)}>
                <span className="dash__mark" aria-hidden>
                  {s.done ? <IconCheck size={13} /> : i + 1}
                </span>
                <span className="dash__steptxt">
                  <b>{s.label}</b>
                  <small>{s.done ? "Hecho" : s.hint}</small>
                </span>
                <span className="sr-only">{s.done ? " (hecho)" : " (pendiente)"}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <ul className="dash__stats" aria-label="Tu producto en números">
        {stats.map((s) => (
          <li key={s.id}>
            <button type="button" className="dash__stat" data-empty={s.empty || undefined} onClick={() => go(s.id)} aria-label={`${s.label}: ${s.value}. ${s.sub}`}>
              <span className="dash__staticon">{s.icon}</span>
              <span className="dash__statlabel">{s.label}</span>
              <span className="dash__statnum">{s.value}</span>
              <span className="dash__statsub">{s.sub}</span>
              <span className="dash__go" aria-hidden>
                <IconChevron size={16} />
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="dash__cols">
        <section className="dash__card" data-tour="kpis" aria-label="Tus límites">
          <div className="dash__cardhead">
            <h3>Tus límites</h3>
            <span className="dash__count">frente al tope de Maker</span>
          </div>
          <div className="dash__meters">
            {[
              { label: "Peticiones por minuto", v: c.limits.rpm, cap: c.cap.rpm, unit: "req/min" },
              { label: "Tokens por mes", v: c.limits.monthlyTokens, cap: c.cap.monthlyTokens, unit: "tokens/mes" },
            ].map((m) => (
              <div key={m.label} className="dash__meter">
                <div className="dash__meterrow">
                  <span>{m.label}</span>
                  <b>{pct(m.v, m.cap)}%</b>
                </div>
                <div className="dash__track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct(m.v, m.cap)} aria-label={m.label}>
                  <i style={{ width: `${pct(m.v, m.cap)}%` }} />
                </div>
                <small>
                  {fmtNum(m.v)} de {fmtNum(m.cap)} {m.unit}
                </small>
              </div>
            ))}
          </div>
          <p className="dash__note">
            {fmtNum(activeKeys(keys).length)} {activeKeys(keys).length === 1 ? "key activa" : "keys activas"} · IA: {c.byok ? PROVIDERS[c.byok.provider].label : "sin conectar"}
          </p>
        </section>

        <section className="dash__card" aria-label="Contexto de marca">
          <div className="dash__cardhead">
            <h3>
              Contexto de marca <span className="beta !ml-1">Beta</span>
            </h3>
            <button type="button" className="dash__link" onClick={() => go("conocimiento")}>
              {kn.enabled ? "Abrir" : "Ver qué es"}
            </button>
          </div>
          <p className="dash__p">
            {!kn.enabled
              ? kn.requestedAt
                ? "Pediste la beta. El equipo de Maker te avisará aquí cuando la activen."
                : "Conecta tu sitio, tu CRM y tus documentos para que Maker aprenda tu propuesta de valor y tu voz. Está en beta: pide acceso."
              : kn.learning
                ? "Maker está leyendo tus fuentes. En unos segundos verás lo que aprendió."
                : kn.profile
                  ? `Maker ya conoce tu marca${kn.suggestions.length ? ` y tiene ${kn.suggestions.length} ${kn.suggestions.length === 1 ? "sugerencia" : "sugerencias"} para ti` : ""}.`
                  : "Conecta de dónde aprende Maker, así responde con tu propuesta de valor y tu voz, y te sugiere mejoras."}
          </p>
          {!kn.enabled && !kn.requestedAt && (
            <button type="button" className="cbtn cbtn--primary glass-pill justify-self-start" onClick={() => requestBeta(c.id)}>
              Pedir acceso a la beta
            </button>
          )}
          <div className="dash__srcs">
            {(Object.keys(SOURCE_KINDS) as (keyof typeof SOURCE_KINDS)[]).map((kind) => {
              const n = kn.sources.filter((s) => s.kind === kind).length;
              return (
                <button key={kind} type="button" onClick={() => go("conocimiento")}>
                  <b>{SOURCE_KINDS[kind].label}</b>
                  <small>{n ? `${n} conectada${n === 1 ? "" : "s"}` : kn.enabled ? "Conectar" : SOURCE_KINDS[kind].hint}</small>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {open > 0 && (
        <button type="button" className="dash__alert" onClick={() => go("soporte")}>
          <IconSparkle size={16} />
          Tienes {open} {open === 1 ? "respuesta" : "respuestas"} del equipo de Maker en Soporte
          <IconChevron size={16} />
        </button>
      )}
    </div>
  );
}
