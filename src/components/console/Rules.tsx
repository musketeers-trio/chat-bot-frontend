"use client";

import { useState } from "react";
import { GLOBAL_RULES, saveRules, type Company, type Rules } from "@/lib/platform";
import { fmtNum } from "./ui";

/**
 * Reglas y límites. Left: what Maker always does (fixed, locked) and what this company adds
 * (four switches + its own instructions). Right: usage limits with sliders, and one save bar that
 * only lights up when something changed.
 */

type RuleKey = "onlyMyBusiness" | "noPrices" | "handoff" | "hidePersonalData";

const Ico = ({ children }: { children: React.ReactNode }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

const RULE_CARDS: { key: RuleKey; title: string; hint: string; tone: string; icon: React.ReactNode }[] = [
  {
    key: "onlyMyBusiness",
    title: "Solo temas de mi negocio",
    hint: "Maker no responde fuera de lo que hace tu empresa.",
    tone: "#3b52ff",
    icon: (
      <Ico>
        <path d="M4 21V8l8-5 8 5v13M9 21v-6h6v6" />
      </Ico>
    ),
  },
  {
    key: "noPrices",
    title: "No hablar de precios",
    hint: "Dirige esas preguntas a tu equipo comercial.",
    tone: "#f59e0b",
    icon: (
      <Ico>
        <path d="M12 3v18M16 7.5c0-1.7-1.8-3-4-3s-4 1.3-4 3 1.8 2.6 4 3 4 1.3 4 3-1.8 3-4 3-4-1.3-4-3" />
      </Ico>
    ),
  },
  {
    key: "handoff",
    title: "Pasar a una persona si se pide",
    hint: "Si el cliente quiere hablar con alguien, Maker lo deriva.",
    tone: "#10b981",
    icon: (
      <Ico>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" />
      </Ico>
    ),
  },
  {
    key: "hidePersonalData",
    title: "Ocultar datos personales",
    hint: "No repite correos, teléfonos ni documentos en las respuestas.",
    tone: "#8b5cf6",
    icon: (
      <Ico>
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12ZM4 4l16 16" />
      </Ico>
    ),
  },
];

function RuleCard({ card, on, onChange }: { card: (typeof RULE_CARDS)[number]; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="rcard" data-on={on}>
      <span className="rcard__icon" style={{ color: card.tone, background: `color-mix(in oklab, ${card.tone} 13%, transparent)` }} aria-hidden>
        {card.icon}
      </span>
      <span className="rcard__text">
        <span className="rcard__title">{card.title}</span>
        <span className="rcard__hint">{card.hint}</span>
      </span>
      <span className="switch" data-on={on} aria-hidden>
        <span />
      </span>
    </button>
  );
}

function Meter({ label, unit, value, cap, onChange, error, id }: { label: string; unit: string; value: string; cap: number; onChange: (v: string) => void; error: string; id: string }) {
  const n = Number(value) || 0;
  const pct = Math.min(100, Math.round((n / cap) * 100));
  return (
    <div className="lmeter" data-error={error ? "true" : undefined}>
      <div className="lmeter__top">
        <label htmlFor={id} className="lmeter__label">
          {label}
        </label>
        <span className="lmeter__pct tabular-nums">{pct}% del plan</span>
      </div>
      <div className="lmeter__row">
        <input id={id} inputMode="numeric" className="lmeter__input tabular-nums" value={value} aria-invalid={error ? true : undefined} aria-describedby={`${id}-d`} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />
        <span className="lmeter__unit">{unit}</span>
      </div>
      <input type="range" className="stud__range" min={0} max={cap} step={Math.max(1, Math.round(cap / 100))} value={Math.min(n, cap)} aria-label={label} onChange={(e) => onChange(e.target.value)} style={{ ["--p" as string]: `${pct}%` }} />
      <p id={`${id}-d`} className="lmeter__hint" role={error ? "alert" : undefined}>
        {error || `Máximo de tu plan: ${fmtNum(cap)}`}
      </p>
    </div>
  );
}

export function RulesTab({ c, app }: { c: Company; app?: { label: string; rules: Rules; onSave: (r: Rules) => void } }) {
  const base = app?.rules ?? c.rules;
  const [rules, setRules] = useState<Rules>(base);
  const [rpm, setRpm] = useState(String(c.limits.rpm));
  const [tokens, setTokens] = useState(String(c.limits.monthlyTokens));
  const [lockOpen, setLockOpen] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => (setRules((r) => ({ ...r, [k]: v })), setJustSaved(false));
  const rpmN = Number(rpm);
  const tokN = Number(tokens);
  const rpmErr = rpmN > c.cap.rpm ? `El máximo para tu empresa es ${fmtNum(c.cap.rpm)}.` : rpmN < 1 ? "Escribe un número mayor a 0." : "";
  const tokErr = tokN > c.cap.monthlyTokens ? `El máximo para tu empresa es ${fmtNum(c.cap.monthlyTokens)}.` : tokN < 1 ? "Escribe un número mayor a 0." : "";
  const dirty = (Object.keys(base) as (keyof Rules)[]).some((k) => rules[k] !== base[k]) || rpmN !== c.limits.rpm || tokN !== c.limits.monthlyTokens;
  const invalid = !!rpmErr || !!tokErr;
  const active = RULE_CARDS.filter((r) => rules[r.key]).length + (rules.extra.trim() ? 1 : 0);

  const save = () => {
    if (invalid || !dirty) return;
    if (app) app.onSave(rules);
    void saveRules(c.id, app ? c.rules : rules, { rpm: rpmN, monthlyTokens: tokN }).then(setJustSaved);
  };
  const discard = () => {
    setRules(base);
    setRpm(String(c.limits.rpm));
    setTokens(String(c.limits.monthlyTokens));
    setJustSaved(false);
  };

  return (
    <div className="rules">
      <div className="rules__main">
        <section className="rsec" aria-label="Reglas de la plataforma">
          <header className="rsec__head">
            <span className="rsec__lock" aria-hidden>
              <Ico>
                <rect x="5" y="11" width="14" height="9" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </Ico>
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="rsec__title">Siempre aplican</h2>
              <p className="rsec__sub">{GLOBAL_RULES.length} reglas de la plataforma. Tú solo puedes añadir restricciones.</p>
            </div>
            <button type="button" className="cbtn !h-9 !px-3 text-[13px]" aria-expanded={lockOpen} onClick={() => setLockOpen((o) => !o)}>
              {lockOpen ? "Ocultar" : "Ver reglas"}
            </button>
          </header>
          {lockOpen && (
            <ul className="rlock">
              {GLOBAL_RULES.map((r) => (
                <li key={r}>
                  <span aria-hidden>
                    <Ico>
                      <path d="m5 12 4.5 4.5L19 7" />
                    </Ico>
                  </span>
                  {r}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rsec" aria-label="Tus restricciones">
          <header className="rsec__head">
            <div className="min-w-0 flex-1">
              <h2 className="rsec__title">{app ? `Restricciones de ${app.label}` : "Tus restricciones"}</h2>
              <p className="rsec__sub">Activa lo que quieres que Maker respete con tus clientes.</p>
            </div>
            <span className="rsec__count tabular-nums">{active} activas</span>
          </header>
          <div className="rgrid">
            {RULE_CARDS.map((card) => (
              <RuleCard key={card.key} card={card} on={rules[card.key]} onChange={(v) => set(card.key, v)} />
            ))}
          </div>
        </section>

        <section className="rsec" aria-label="Instrucciones propias">
          <header className="rsec__head">
            <div className="min-w-0 flex-1">
              <h2 className="rsec__title">Instrucciones propias</h2>
              <p className="rsec__sub">Con tus palabras. Solo pueden restringir lo que Maker hace, no ampliarlo.</p>
            </div>
            <span className="rsec__count tabular-nums" aria-live="polite">
              {rules.extra.length}/600
            </span>
          </header>
          <textarea
            rows={4}
            maxLength={600}
            className="input rtext"
            aria-label="Instrucciones propias"
            placeholder="Ej.: Nunca prometas fechas de entrega. Si preguntan por devoluciones, comparte el enlace de la política."
            value={rules.extra}
            onChange={(e) => set("extra", e.target.value)}
          />
        </section>
      </div>

      <aside className="rules__side" aria-label="Límites de uso">
        <section className="rsec rsec--sticky">
          <header className="rsec__head">
            <div className="min-w-0 flex-1">
              <h2 className="rsec__title">Límites de uso</h2>
              <p className="rsec__sub">{app ? "Valen para toda tu empresa, no solo para esta app." : "Topes más bajos que tu plan para controlar el gasto."}</p>
            </div>
          </header>
          <Meter id="lim-rpm" label="Solicitudes por minuto" unit="req/min" value={rpm} cap={c.cap.rpm} error={rpmErr} onChange={(v) => (setRpm(v), setJustSaved(false))} />
          <Meter id="lim-tok" label="Tokens por mes" unit="tokens" value={tokens} cap={c.cap.monthlyTokens} error={tokErr} onChange={(v) => (setTokens(v), setJustSaved(false))} />
          <div className="rsave" data-dirty={dirty || undefined}>
            <span role="status" className="rsave__state">
              {dirty ? "Cambios sin guardar" : justSaved ? "✓ Guardado" : "Todo guardado"}
            </span>
            <div className="rsave__btns">
              <button type="button" className="cbtn" onClick={discard} disabled={!dirty}>
                Descartar
              </button>
              <button type="button" className="cbtn cbtn--primary glass-pill" onClick={save} disabled={!dirty || invalid}>
                Guardar
              </button>
            </div>
          </div>
        </section>
      </aside>
    </div>
  );
}
