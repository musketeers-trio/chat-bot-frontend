"use client";

import { useEffect, useState } from "react";
import { describeEvent, kindLabel, useActivity, type ActivityEvent, type ActivitySeverity } from "@/lib/activity";
import type { Company } from "@/lib/platform";
import { listUsers } from "@/lib/users";
import { Field, Tabs, fmtAgo, fmtNum } from "./ui";

/** Severity uses the colours the console already has: grey is normal, amber a warning, red an error. */
const SEVERITY: Record<ActivitySeverity, { s: string; label: string }> = {
  info: { s: "revoked", label: "Normal" },
  warn: { s: "pending", label: "Aviso" },
  error: { s: "rejected", label: "Error" },
};

type View = "todo" | "problemas";

/**
 * What happens to each client: what they write, answers that failed, skills that did not respond and
 * dropped connections. One screen for two audiences: the Maker team passes `companies` and sees every
 * company; a company passes nothing and sees only itself (the backend enforces it, not this screen).
 */
export function Tracking({ companies }: { companies?: Company[] }) {
  const team = companies !== undefined;
  const [companyId, setCompanyId] = useState("");
  const [draft, setDraft] = useState("");
  const [person, setPerson] = useState("");
  const [view, setView] = useState<View>("todo");
  const [page, setPage] = useState(1);

  const { list, error, loading, refresh } = useActivity({
    ...(team && companyId ? { companyId } : {}),
    ...(person ? { endUserId: person } : {}),
    problemsOnly: view === "problemas",
    page,
  });

  const names = new Map((companies ?? []).map((c) => [c.id, c.name]));

  // The console's own chat identifies the person by their account id: the Maker team sees who it is.
  const [people, setPeople] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!team) return;
    let alive = true;
    void listUsers().then((r) => {
      if (alive && r.ok) setPeople(new Map(r.data.map((u) => [u.id, u.companyName ? `${u.email} (${u.companyName})` : u.email])));
    });
    return () => {
      alive = false;
    };
  }, [team]);
  const filtered = !!person || view === "problemas" || !!companyId;

  const pickPerson = (id: string) => {
    setDraft(id);
    setPerson(id);
    setPage(1);
  };

  return (
    <section className="glass panel" aria-label="Seguimiento">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Seguimiento de clientes</h2>
          <p className="mt-1 text-sm text-muted">
            {team
              ? "Qué le pasa a cada cliente de cada empresa: lo que escribe y sus problemas de conexión."
              : "Qué le pasa a cada cliente que habla con tu asistente desde tu app: lo que escribe y sus problemas de conexión."}
          </p>
        </div>
        <button type="button" className="cbtn" onClick={refresh} disabled={loading}>
          {loading ? "Cargando…" : "Actualizar"}
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[auto_1fr] sm:items-end">
        <Tabs
          label="Qué mostrar"
          value={view}
          onChange={(v) => {
            setView(v);
            setPage(1);
          }}
          tabs={[
            { id: "todo", label: "Todo" },
            { id: "problemas", label: "Solo problemas" },
          ]}
        />
        <form
          className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setPerson(draft.trim());
            setPage(1);
          }}
        >
          <Field label="Cliente" hint="El id con el que la app de la empresa identifica a la persona.">
            {({ id, describedBy }) => (
              <input
                id={id}
                aria-describedby={describedBy}
                className="input !py-2.5"
                maxLength={128}
                placeholder="Todos los clientes"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            )}
          </Field>
          <div className="flex gap-2">
            <button className="cbtn cbtn--primary glass-pill" type="submit">
              Buscar
            </button>
            {(person || draft) && (
              <button type="button" className="cbtn" onClick={() => pickPerson("")}>
                Quitar
              </button>
            )}
          </div>
        </form>
        {team && (
          <Field label="Empresa">
            {({ id }) => (
              <select
                id={id}
                className="input !py-2.5"
                value={companyId}
                onChange={(e) => {
                  setCompanyId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Todas las empresas</option>
                {[...(companies ?? [])]
                  .sort((a, b) => a.name.localeCompare(b.name, "es"))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            )}
          </Field>
        )}
      </div>

      {error && (
        <p role="alert" className="rise mt-4 rounded-2xl border border-[var(--danger,#e5484d)] bg-[var(--glass-solid)] px-4 py-3 text-sm">
          {error}
        </p>
      )}
      {loading && !list && !error && <p className="py-8 text-center text-sm text-muted">Cargando…</p>}
      {list && list.events.length === 0 && (
        <p className="py-8 text-center text-sm text-muted">
          {filtered
            ? "No hay eventos con estos filtros."
            : team
              ? "Todavía no hay actividad."
              : "Todavía no hay actividad. Aparece aquí cuando tus clientes hablan con tu asistente a través de tu app, con tu key. Los chats de prueba de esta consola no se registran en tu seguimiento."}
        </p>
      )}

      {list && list.events.length > 0 && (
        <ul className="mt-2" aria-busy={loading}>
          {list.events.map((e) => (
            <Line
              key={e.id}
              e={e}
              people={people}
              {...(team ? { company: names.get(e.companyId) ?? "Chat de prueba de la consola" } : {})}
              onPerson={pickPerson}
            />
          ))}
        </ul>
      )}

      {list && list.total > 0 && (
        <nav className="mt-3 flex items-center justify-between gap-3" aria-label="Páginas del seguimiento">
          <button type="button" className="cbtn" disabled={page <= 1 || loading} onClick={() => setPage((n) => Math.max(1, n - 1))}>
            Anterior
          </button>
          <span className="text-center text-sm text-muted">
            Página {list.page} de {list.totalPages} · {fmtNum(list.total)} {list.total === 1 ? "evento" : "eventos"}
          </span>
          <button type="button" className="cbtn" disabled={page >= list.totalPages || loading} onClick={() => setPage((n) => n + 1)}>
            Siguiente
          </button>
        </nav>
      )}
    </section>
  );
}

function Line({ e, company, people, onPerson }: { e: ActivityEvent; company?: string; people: Map<string, string>; onPerson: (id: string) => void }) {
  const severity = SEVERITY[e.severity];
  const note = describeEvent(e);
  const person = e.endUserId;
  return (
    <li className="border-t border-line py-3 first:border-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-[15px] font-medium">{kindLabel(e.kind)}</p>
        <div className="flex items-center gap-3">
          <span className="pill" data-s={severity.s}>
            {severity.label}
          </span>
          <time className="text-sm text-subtle" dateTime={new Date(e.at).toISOString()} title={new Date(e.at).toLocaleString("es-CO")}>
            {fmtAgo(e.at)}
          </time>
        </div>
      </div>
      <p className="mt-0.5 text-[13px] text-muted">
        {person ? (
          <button type="button" className="underline-offset-2 hover:underline" title="Ver solo a este cliente" onClick={() => onPerson(person)}>
            Cliente {people.get(person) ?? person}
          </button>
        ) : (
          "Cliente sin identificar"
        )}
        {company && <> · {company}</>}
      </p>
      {e.text && <p className="mt-1.5 rounded-xl border border-line bg-[var(--glass-solid)] px-3 py-2 text-[14.5px] break-words whitespace-pre-wrap">{e.text}</p>}
      {note && <p className="mt-1.5 text-[13.5px] text-muted">{note}</p>}
    </li>
  );
}
