"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import type { Platform } from "@/lib/platform";
import { PERIODS, sampleLogs, statusClass, summarize, useApiLogs, type ApiLog, type Filters, type Period, type StatusFilter } from "@/lib/logs";
import { IconChevron } from "../icons";
import { fmtNum, Tabs } from "./ui";

type Role = "super" | "company";
type Tab = "actividad" | "api";

/* ---------- small helpers ---------- */

const time = (t: number) => new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit", hour12: false }).format(t);
const timeSec = (t: number) => new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(t);
const dayKey = (t: number) => new Date(t).toDateString();
function dayLabel(t: number) {
  const today = new Date().setHours(0, 0, 0, 0);
  const d = new Date(t).setHours(0, 0, 0, 0);
  if (d === today) return "Hoy";
  if (d === today - 86_400_000) return "Ayer";
  return new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long" }).format(t);
}
const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")} s` : `${Math.round(n)} ms`);

/** A spreadsheet would run a cell that starts with = + - @ as a formula: neutralize it. */
const cell = (v: string | number) => {
  const s = String(v);
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
function download(name: string, head: string[], rows: (string | number)[][]) {
  const csv = [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const stamp = () => new Date().toISOString().slice(0, 10);

const Svg = ({ children, size = 16 }: { children: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
const SearchI = () => (
  <Svg>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Svg>
);
const DownI = () => (
  <Svg>
    <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
  </Svg>
);
const RefreshI = () => (
  <Svg>
    <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />
  </Svg>
);
const CopyI = () => (
  <Svg size={14}>
    <rect x="9" y="9" width="11" height="11" rx="2.5" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </Svg>
);

function Search({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <label className="lg__search">
      <SearchI />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} maxLength={80} />
    </label>
  );
}

function Chips<T extends string>({ value, onChange, opts, label }: { value: T; onChange: (v: T) => void; opts: { id: T; label: string }[]; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {opts.map((o) => (
        <button key={o.id} className="chip2" data-on={value === o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The current time, refreshed every minute, so "today" and "last hour" stay right while the page is open. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/* ---------- the view: two tabs ---------- */

export function Logs({ p, role }: { p: Platform; role: Role }) {
  const [tab, setTab] = useState<Tab>("actividad");
  return (
    <div className="lg">
      <Tabs
        label="Tipo de log"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "actividad", label: "Actividad" },
          { id: "api", label: "Uso de la API" },
        ]}
      />
      {tab === "actividad" ? <ActivityLog p={p} role={role} /> : <ApiLogs p={p} role={role} />}
    </div>
  );
}

/* ---------- 1. Activity: what happened on the account ---------- */

type Span = "today" | "7d" | "30d" | "all";
const SPANS: { id: Span; label: string; ms: number }[] = [
  { id: "today", label: "Hoy", ms: 0 },
  { id: "7d", label: "7 días", ms: 7 * 86_400_000 },
  { id: "30d", label: "30 días", ms: 30 * 86_400_000 },
  { id: "all", label: "Todo", ms: Infinity },
];

function ActivityLog({ p, role }: { p: Platform; role: Role }) {
  const [q, setQ] = useState("");
  const [span, setSpan] = useState<Span>("30d");
  const [company, setCompany] = useState("");

  const now = useNow();
  const rows = useMemo(() => {
    const from = span === "all" ? 0 : span === "today" ? new Date(now).setHours(0, 0, 0, 0) : now - SPANS.find((s) => s.id === span)!.ms;
    const needle = q.trim().toLowerCase();
    const name = company ? p.companies.find((c) => c.id === company)?.name.toLowerCase() : "";
    return p.log.filter((l) => l.at >= from && (!needle || l.text.toLowerCase().includes(needle)) && (!name || l.text.toLowerCase().includes(name))).sort((a, b) => b.at - a.at);
  }, [p.log, p.companies, q, span, company, now]);

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: typeof rows }[] = [];
    for (const r of rows) {
      const k = dayKey(r.at);
      const g = out[out.length - 1];
      if (g && g.key === k) g.items.push(r);
      else out.push({ key: k, label: dayLabel(r.at), items: [r] });
    }
    return out;
  }, [rows]);

  return (
    <section className="glass panel lg__box" aria-label="Actividad">
      <div className="lg__bar">
        <Search value={q} onChange={setQ} placeholder="Buscar en la actividad…" label="Buscar en la actividad" />
        <button
          className="cbtn lg__btn"
          disabled={rows.length === 0}
          onClick={() => download(`actividad-${stamp()}.csv`, ["fecha", "evento"], rows.map((r) => [new Date(r.at).toISOString(), r.text]))}
          data-tip="Descarga lo que ves como archivo CSV"
          data-tip-pos="bottom"
          data-tip-align="end"
        >
          <DownI /> Exportar
        </button>
      </div>
      <div className="lg__bar lg__bar--sub">
        <Chips value={span} onChange={setSpan} opts={SPANS} label="Periodo" />
        {role === "super" && (
          <select className="lg__select" value={company} onChange={(e) => setCompany(e.target.value)} aria-label="Filtrar por empresa" data-tip="Solo lo que menciona a esa empresa" data-tip-pos="bottom">
            <option value="">Todas las empresas</option>
            {p.companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <p className="lg__count" aria-live="polite">
        {rows.length === 0 ? "Sin resultados" : `${fmtNum(rows.length)} ${rows.length === 1 ? "evento" : "eventos"}`}
      </p>

      {p.log.length === 0 ? (
        <p className="lg__empty">Todavía no hay actividad. Aquí verás aprobaciones, keys y cambios a medida que ocurran.</p>
      ) : rows.length === 0 ? (
        <p className="lg__empty">Nada coincide con esa búsqueda. Prueba con otro periodo o quita un filtro.</p>
      ) : (
        groups.map((g) => (
          <div key={g.key} className="lg__day">
            <h3 className="lg__dayname">{g.label}</h3>
            <ul>
              {g.items.map((l) => (
                <li key={l.id} className="lg__ev">
                  <time dateTime={new Date(l.at).toISOString()} data-tip={new Date(l.at).toLocaleString("es-CO")} data-tip-pos="top">
                    {time(l.at)}
                  </time>
                  <Highlight text={l.text} needle={q} />
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

function Highlight({ text, needle }: { text: string; needle: string }) {
  const n = needle.trim();
  if (!n) return <span>{text}</span>;
  const i = text.toLowerCase().indexOf(n.toLowerCase());
  if (i < 0) return <span>{text}</span>;
  return (
    <span>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + n.length)}</mark>
      {text.slice(i + n.length)}
    </span>
  );
}

/* ---------- 2. API usage: every call an app made to Maker ---------- */

function ApiLogs({ p, role }: { p: Platform; role: Role }) {
  const [filters, setFilters] = useState<Filters>({ period: "24h", status: "all", companyId: "", q: "" });
  const [live, setLive] = useState(false);
  const [sample, setSample] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  const real = useApiLogs(filters, live && !sample);
  const sampleRows = useMemo(() => (sample ? sampleLogs(p.companies) : []), [sample, p.companies]);

  // Sample rows are filtered here the same way the server would filter real ones.
  const now = useNow();
  const rows = useMemo(() => {
    if (!sample) return real.rows;
    const from = now - PERIODS[filters.period].ms;
    const needle = filters.q.trim().toLowerCase();
    return sampleRows.filter(
      (r) =>
        r.at >= from &&
        (filters.status === "all" || (filters.status === "ok" ? r.status < 400 : r.status >= 400)) &&
        (!filters.companyId || r.companyId === filters.companyId) &&
        (!needle || `${r.path} ${r.requestId} ${r.errorCode}`.toLowerCase().includes(needle)),
    );
  }, [sample, real.rows, sampleRows, filters, now]);

  const sum = useMemo(() => summarize(rows), [rows]);
  const unavailable = real.unavailable && !sample;

  return (
    <section className="glass panel lg__box" aria-label="Uso de la API">
      {sample && (
        <p className="lg__note" role="status">
          Datos de ejemplo para que veas cómo se verá. No son llamadas reales.
          <button className="lg__link" onClick={() => setSample(false)}>
            Quitar ejemplo
          </button>
        </p>
      )}

      <div className="lg__bar">
        <Search value={filters.q} onChange={(q) => set({ q })} placeholder="Endpoint, error o ID de solicitud…" label="Buscar en los logs de la API" />
        <button className="lg__live" data-on={live} aria-pressed={live} onClick={() => setLive((v) => !v)} disabled={sample || unavailable} data-tip="Se actualiza solo cada 10 segundos" data-tip-pos="bottom">
          <i aria-hidden /> En vivo
        </button>
        <button className="cbtn lg__btn" onClick={() => void real.reload()} disabled={sample || unavailable || real.loading} data-tip="Volver a cargar" data-tip-pos="bottom" aria-label="Recargar">
          <RefreshI />
        </button>
        <button
          className="cbtn lg__btn"
          disabled={rows.length === 0}
          onClick={() =>
            download(
              `uso-api-${stamp()}.csv`,
              ["fecha", "empresa", "key", "metodo", "ruta", "estado", "latencia_ms", "tokens_entrada", "tokens_salida", "error", "id_solicitud"],
              rows.map((r) => [new Date(r.at).toISOString(), r.companyName, r.keyLast4 ? `…${r.keyLast4}` : "", r.method, r.path, r.status, r.latencyMs, r.inputTokens, r.outputTokens, r.errorCode, r.requestId]),
            )
          }
          data-tip="Descarga lo que ves como archivo CSV"
          data-tip-pos="bottom"
          data-tip-align="end"
        >
          <DownI /> Exportar
        </button>
      </div>
      <div className="lg__bar lg__bar--sub">
        <Chips value={filters.period} onChange={(period: Period) => set({ period })} opts={(Object.keys(PERIODS) as Period[]).map((id) => ({ id, label: PERIODS[id].label }))} label="Periodo" />
        <Chips<StatusFilter>
          value={filters.status}
          onChange={(status) => set({ status })}
          opts={[
            { id: "all", label: "Todas" },
            { id: "ok", label: "Exitosas" },
            { id: "error", label: "Con error" },
          ]}
          label="Resultado"
        />
        {role === "super" && (
          <select className="lg__select" value={filters.companyId} onChange={(e) => set({ companyId: e.target.value })} aria-label="Filtrar por empresa">
            <option value="">Todas las empresas</option>
            {p.companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {unavailable ? (
        <div className="lg__state">
          <b>Los logs de uso aún no están disponibles</b>
          <p>Esta vista se enciende sola en cuanto el servidor los publique. No hay nada que hacer de tu lado.</p>
          <button className="cbtn" onClick={() => setSample(true)}>
            Ver con datos de ejemplo
          </button>
        </div>
      ) : real.loading && !sample && !real.loaded ? (
        <div className="lg__skel" aria-busy="true" aria-label="Cargando">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} />
          ))}
        </div>
      ) : (
        <>
          <div className="lg__sum" aria-label="Resumen de lo que ves">
            <Stat label="Solicitudes" value={fmtNum(sum.total)} hint={real.next && !sample ? "las más recientes" : "en este periodo"} />
            <Stat label="Con error" value={`${(sum.errorRate * 100).toFixed(sum.errorRate && sum.errorRate < 0.1 ? 1 : 0).replace(".", ",")}%`} hint={`${fmtNum(sum.errors)} de ${fmtNum(sum.total)}`} bad={sum.errorRate > 0.1} />
            <Stat label="Latencia" value={ms(sum.p50)} hint={`p95 ${ms(sum.p95)}`} />
            <Stat label="Tokens" value={fmtNum(sum.tokens)} hint="entrada + salida" />
          </div>

          {real.error && !sample && (
            <p className="lg__err" role="alert">
              {real.error}
              <button className="lg__link" onClick={() => void real.reload()}>
                Reintentar
              </button>
            </p>
          )}

          {rows.length === 0 ? (
            <p className="lg__empty">{real.loading ? "Cargando…" : "No hay llamadas con esos filtros. Prueba con un periodo más largo."}</p>
          ) : (
            <div className="lg__scroll">
              <table className="lg__table">
                <thead>
                  <tr>
                    <th>Hora</th>
                    {role === "super" && <th>Empresa</th>}
                    <th>Key</th>
                    <th>Endpoint</th>
                    <th>Estado</th>
                    <th className="num">Latencia</th>
                    <th className="num">Tokens</th>
                    <th aria-label="Detalle" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Row key={r.id} r={r} role={role} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {real.next && !sample && (
            <div className="lg__more">
              <button className="cbtn" onClick={() => void real.loadMore()} disabled={real.more}>
                {real.more ? "Cargando…" : "Cargar más"}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Stat({ label, value, hint, bad }: { label: string; value: string; hint?: string; bad?: boolean }) {
  return (
    <div className="lg__stat" data-bad={bad}>
      <p>{label}</p>
      <b>{value}</b>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function Row({ r, role, open, onToggle }: { r: ApiLog; role: Role; open: boolean; onToggle: () => void }) {
  const cls = statusClass(r.status);
  const [copied, setCopied] = useState(false);
  const cols = role === "super" ? 8 : 7;
  return (
    <Fragment>
      <tr className="lg__row" data-open={open} data-s={cls}>
        <td data-l="Hora">
          <time dateTime={new Date(r.at).toISOString()} data-tip={new Date(r.at).toLocaleString("es-CO")} data-tip-pos="top">
            {timeSec(r.at)}
          </time>
        </td>
        {role === "super" && <td data-l="Empresa">{r.companyName || "—"}</td>}
        <td data-l="Key">{r.keyLast4 ? <code>{r.keyLabel ? `${r.keyLabel} · ` : ""}…{r.keyLast4}</code> : "—"}</td>
        <td data-l="Endpoint" className="lg__ep">
          <b>{r.method}</b> <span>{r.path}</span>
        </td>
        <td data-l="Estado">
          <span className="lg__st" data-s={cls}>
            {r.status}
          </span>
        </td>
        <td data-l="Latencia" className="num">
          {ms(r.latencyMs)}
        </td>
        <td data-l="Tokens" className="num">
          {r.inputTokens + r.outputTokens ? fmtNum(r.inputTokens + r.outputTokens) : "—"}
        </td>
        <td className="lg__tog">
          <button onClick={onToggle} aria-expanded={open} aria-label={open ? "Ocultar detalle" : "Ver detalle"} data-tip={open ? "Ocultar detalle" : "Ver detalle"} data-tip-pos="top" data-tip-align="end">
            <IconChevron size={16} style={{ transform: open ? "rotate(90deg)" : "none" }} />
          </button>
        </td>
      </tr>
      {open && (
        <tr className="lg__detail">
          <td colSpan={cols}>
            <dl>
              <div>
                <dt>ID de solicitud</dt>
                <dd>
                  <code>{r.requestId || "—"}</code>
                  {r.requestId && (
                    <button
                      className="lg__copy"
                      onClick={() => {
                        void navigator.clipboard?.writeText(r.requestId).then(() => {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        });
                      }}
                      data-tip="Cópialo y pásaselo al equipo si necesitas ayuda"
                      data-tip-pos="top"
                    >
                      <CopyI /> {copied ? "Copiado" : "Copiar"}
                    </button>
                  )}
                </dd>
              </div>
              {(r.provider || r.model) && (
                <div>
                  <dt>Modelo</dt>
                  <dd>{[r.provider, r.model].filter(Boolean).join(" · ")}</dd>
                </div>
              )}
              <div>
                <dt>Tokens</dt>
                <dd>
                  {fmtNum(r.inputTokens)} de entrada · {fmtNum(r.outputTokens)} de salida
                </dd>
              </div>
              {r.errorCode && (
                <div className="lg__errline">
                  <dt>Error</dt>
                  <dd>
                    <code>{r.errorCode}</code> {r.errorMessage}
                  </dd>
                </div>
              )}
            </dl>
            <p className="lg__priv">Por privacidad, los logs no guardan el texto de los mensajes ni tus keys.</p>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
