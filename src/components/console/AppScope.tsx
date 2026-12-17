"use client";

import { IconKey } from "../icons";
import { companyStore, str } from "@/lib/company-store";
import { groupOf, patchGroup, useGraph, type Facts } from "@/lib/appgraph";

/* Which app Reglas / Contexto is showing (remembered per company). "" = the list of all apps. */
const scope = companyStore("scope", 2, (raw) => ({ id: str((raw as { id?: unknown } | null)?.id, 48) }), { id: "" });

/** Opens Reglas / Contexto straight on one app (used by the widgets in Integraciones). */
export const setScopeApp = (companyId: string, appId: string) => void scope.write(companyId, { id: appId });

export type ScopeApp = { id: string; label: string };

type Piece = "rules" | "know";
const NAME: Record<Piece, { page: string; noun: string }> = {
  rules: { page: "Reglas", noun: "las reglas" },
  know: { page: "Contexto", noun: "el contexto" },
};

/**
 * Reglas and Contexto are configured per app. First the person sees every app with a summary of what it uses;
 * opening one shows that app's own settings (children), under a bar with the way back and an on/off for the piece.
 */
export function AppScope({
  companyId,
  apps,
  piece,
  facts,
  summary,
  extra,
  onCreate,
  children,
  flat,
}: {
  companyId: string;
  apps: ScopeApp[];
  piece: Piece;
  facts: Facts;
  /** One line about what the app has for this piece, shown on its card */
  summary: (appId: string) => string;
  /** Extra controls in the detail bar (for example, which knowledge sources the app uses) */
  extra?: (appId: string) => React.ReactNode;
  onCreate: () => void;
  children: (appId: string) => React.ReactNode;
  /** Full-bleed workspaces: the bar sits on top as a flat strip */
  flat?: boolean;
}) {
  const saved = scope.useStore(companyId).id;
  const graph = useGraph(companyId);
  const current = apps.find((a) => a.id === saved);
  const { page, noun } = NAME[piece];

  if (!apps.length) {
    return (
      <div className="appscope appscope--empty">
        <span className="appscope__ico" aria-hidden>
          <IconKey size={22} />
        </span>
        <div className="appscope__txt">
          <b>Primero, crea tu app</b>
          <p>
            Esto se configura <b>por app</b>. Créala en Integraciones con una key; desde su widget de {page} llegas aquí a configurarlo.
          </p>
        </div>
        <button type="button" className="cbtn cbtn--primary glass-pill" onClick={onCreate}>
          Ir a Integraciones
        </button>
      </div>
    );
  }

  if (!current) {
    return (
      <section className="aplist" aria-label={`${page} por app`}>
        <header className="aplist__head">
          <h2 className="aplist__title">{page} por app</h2>
          <p className="aplist__sub">Cada app de tu empresa puede tener lo suyo. Entra a una para configurarla.</p>
        </header>
        <div className="aplist__grid">
          {apps.map((a) => {
            const on = groupOf(graph, a.id, facts)[piece];
            return (
              <article key={a.id} className="apcard" data-on={on || undefined}>
                <button type="button" className="apcard__open" onClick={() => scope.write(companyId, { id: a.id })} aria-label={`Configurar ${noun} de ${a.label}`}>
                  <span className="apcard__name">{a.label}</span>
                  <span className="apcard__sum">{summary(a.id)}</span>
                  <span className="apcard__go" aria-hidden>
                    Configurar
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </span>
                </button>
                <span className="apcard__state" data-on={on}>
                  {on ? "En uso" : "No la usa"}
                </span>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  const on = groupOf(graph, current.id, facts)[piece];
  return (
    <div className={flat ? "scopewrap" : "apdetail"}>
      <div className="appscope" data-flat={flat || undefined}>
        <div className="appscope__row">
          <button type="button" className="skback" onClick={() => scope.write(companyId, { id: "" })}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m15 6-6 6 6 6" />
            </svg>
            {page}
          </button>
          <span className="appscope__sep" aria-hidden>
            /
          </span>
          <h2 className="appscope__app">{current.label}</h2>
        </div>
        {extra?.(current.id)}
        <div className="appscope__use">
          <span>Usar {noun} en esta app</span>
          <button type="button" role="switch" aria-checked={on} aria-label={`Usar ${noun} en ${current.label}`} className="switch" data-on={on} onClick={() => patchGroup(companyId, current.id, { [piece]: !on })}>
            <span />
          </button>
        </div>
      </div>
      {children(current.id)}
    </div>
  );
}
