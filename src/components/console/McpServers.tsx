"use client";

import { useCallback, useEffect, useId, useState } from "react";
import {
  connectMcpServer,
  deleteMcpServer,
  describeReport,
  listMcpServers,
  MCP_SLUG,
  syncMcpServer,
  updateMcpServer,
  type McpReport,
  type McpServer,
} from "@/lib/mcp";
import { keysFromBackend, listKeys, type MuskKey } from "@/lib/keys";
import { Field, fmtAgo } from "./ui";

/** How Musk authenticates to the server: a Musk API key, a token of its own, or nothing. */
type Auth = "key" | "token" | "none";
type Draft = { slug: string; url: string; token: string; auth: Auth; apiKeyId: string };
const EMPTY: Draft = { slug: "", url: "", token: "", auth: "key", apiKeyId: "" };

/**
 * MCP servers: the company gives one address and Musk reads its tools. Each tool shows up in
 * Skills as `server__tool`, switched off and asking for confirmation, until the company turns it on.
 */
export function McpServersTab({ startNew = false, onOpenSkills }: { startNew?: boolean; onOpenSkills?: () => void }) {
  const [servers, setServers] = useState<McpServer[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [adding, setAdding] = useState(startNew);
  const [report, setReport] = useState<{ slug: string; report: McpReport } | null>(null);
  const [notice, setNotice] = useState("");
  const [keys, setKeys] = useState<MuskKey[]>([]);

  const refresh = useCallback(async () => {
    const r = await listMcpServers();
    if (r.ok) {
      setServers(r.data);
      setLoadError("");
    } else setLoadError(r.message);
    if (keysFromBackend()) {
      const k = await listKeys();
      if (k.ok) setKeys(k.data);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the list lives on the server; this loads it when the tab opens
    void refresh();
  }, [refresh]);

  const showReport = (slug: string, r: McpReport) => {
    setNotice("");
    setReport({ slug, report: r });
  };

  return (
    <div className="grid gap-5">
      <section className="glass panel" aria-label="Servidores MCP">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold">Servidores MCP</h2>
            <p className="mt-1 text-sm text-muted">
              Si tu app ya tiene un servidor MCP, no tienes que crear las skills una por una: nos das la dirección y Musk lee todas sus herramientas. Cada herramienta aparece en Skills con el nombre <code className="secret">servidor__herramienta</code>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onOpenSkills && servers !== null && servers.length > 0 && (
              <button className="cbtn glass-pill" onClick={onOpenSkills}>
                Ver y activar herramientas
              </button>
            )}
            {!adding && (
              <button className="cbtn cbtn--primary glass-pill" onClick={() => setAdding(true)}>
                Conectar servidor
              </button>
            )}
          </div>
        </div>
        <p className="mt-3 rounded-2xl border border-line bg-[var(--glass-solid)] px-4 py-3 text-[13.5px] text-muted">
          Las herramientas nuevas llegan apagadas y piden confirmación antes de cada llamada. Revisa qué hace cada una y actívala en Skills. Si una herramienta cambia en tu servidor, la apagamos hasta que la revises de nuevo.
        </p>
        {notice && (
          <p role="status" className="mt-3 text-sm text-muted">
            {notice}
          </p>
        )}
      </section>

      {report && <ReportPanel slug={report.slug} report={report.report} onDone={() => setReport(null)} onOpenSkills={onOpenSkills} />}

      {adding && (
        <ConnectForm
          keys={keys}
          onCancel={() => setAdding(false)}
          onSave={async (d) => {
            const r = await connectMcpServer({ slug: d.slug, url: d.url, token: d.auth === "token" ? d.token : "", ...(d.auth === "key" ? { apiKeyId: d.apiKeyId } : {}) });
            if (!r.ok) return r.message;
            setAdding(false);
            showReport(r.data.server.slug, r.data.report);
            await refresh();
            return undefined;
          }}
        />
      )}

      <section aria-label="Tus servidores MCP" className="grid gap-3">
        {loadError && <p className="text-sm text-danger">{loadError}</p>}
        {servers === null && !loadError && <p className="py-6 text-center text-sm text-muted">Cargando…</p>}
        {servers?.length === 0 && !adding && (
          <div className="glass panel text-center">
            <p className="text-[15px] font-medium">Aún no tienes servidores MCP.</p>
            <p className="mt-1 text-sm text-muted">Conecta uno para que Musk use las herramientas de tu app.</p>
          </div>
        )}
        {servers?.map((s) => (
          <ServerCard
            key={s.id}
            s={s}
            keys={keys}
            onReport={(r) => showReport(s.slug, r)}
            onChanged={async (message) => {
              if (message) {
                setReport(null);
                setNotice(message);
              }
              await refresh();
            }}
          />
        ))}
      </section>
    </div>
  );
}

function ConnectForm({ keys, onSave, onCancel }: { keys: MuskKey[]; onSave: (d: Draft) => Promise<string | undefined>; onCancel: () => void }) {
  const usable = keys.filter((k) => k.revokedAt === null && k.mcpEnabled);
  const [d, setD] = useState<Draft>({ ...EMPTY, auth: keysFromBackend() ? "key" : "token", apiKeyId: usable[0]?.id ?? "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!MCP_SLUG.test(d.slug.trim())) return setErr("El nombre necesita 2 a 30 caracteres: minúsculas, números y _, empezando por una letra.");
    if (!/^https?:\/\//i.test(d.url.trim())) return setErr("La dirección debe empezar por https://");
    if (d.auth === "token" && /\s/.test(d.token.trim())) return setErr("El token no puede tener espacios.");
    if (d.auth === "key" && !d.apiKeyId) return setErr("Elige una API key con MCP encendido, o usa un token propio.");
    setBusy(true);
    setErr("");
    const message = await onSave(d);
    setBusy(false);
    if (message) setErr(message);
  };

  return (
    <form className="glass panel grid gap-4" onSubmit={submit} noValidate aria-label="Conectar servidor MCP">
      <h2 className="text-lg font-semibold">Conectar servidor MCP</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" hint="Minúsculas, números y _. Va delante de cada herramienta, por ejemplo sos__crear_servicio.">
          {({ id, describedBy }) => (
            <input id={id} aria-describedby={describedBy} className="input !py-2.5" placeholder="sos" value={d.slug} onChange={(e) => set("slug", e.target.value)} />
          )}
        </Field>
        <Field label="Dirección del servidor" hint="La URL de tu servidor MCP (Streamable HTTP). Debe ser https y pública.">
          {({ id, describedBy }) => (
            <input id={id} aria-describedby={describedBy} className="input !py-2.5" placeholder="https://api.tuapp.com/mcp" value={d.url} onChange={(e) => set("url", e.target.value)} />
          )}
        </Field>
      </div>

      <AuthPicker keys={keys} auth={d.auth} apiKeyId={d.apiKeyId} token={d.token} onChange={(patch) => setD((x) => ({ ...x, ...patch }))} />

      {err && (
        <p role="alert" className="text-sm text-danger">
          {err}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={busy}>
          {busy ? "Leyendo herramientas…" : "Conectar"}
        </button>
        <button className="cbtn" type="button" onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function ReportPanel({ slug, report, onDone, onOpenSkills }: { slug: string; report: McpReport; onDone: () => void; onOpenSkills?: () => void }) {
  const groups: [string, string[]][] = [
    ["Nuevas", report.added],
    ["Cambiaron (apagadas)", report.changed],
    ["Quitadas", report.removed],
  ];
  return (
    <section className="glass panel" role="status" aria-label={`Herramientas de ${slug}`}>
      <h3 className="text-[15px] font-semibold">Leímos «{slug}»</h3>
      <p className="mt-1 text-sm text-muted">{describeReport(report)}</p>
      {groups
        .filter(([, names]) => names.length > 0)
        .map(([title, names]) => (
          <p key={title} className="mt-2 text-[13px] text-subtle">
            {title}: {names.map((n) => <code key={n} className="secret mr-1.5">{n}</code>)}
          </p>
        ))}
      {report.skipped.length > 0 && (
        <ul className="mt-2 grid gap-1 text-[13px] text-subtle">
          {report.skipped.map((s) => (
            <li key={s.tool}>
              No usamos <code className="secret">{s.tool}</code>: {s.reason}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {onOpenSkills && (report.added.length > 0 || report.changed.length > 0) && (
          <button className="cbtn cbtn--primary !h-8" onClick={onOpenSkills}>
            Revisar en Skills
          </button>
        )}
        <button className="cbtn !h-8" onClick={onDone}>
          Entendido
        </button>
      </div>
    </section>
  );
}

function ServerCard({ s, keys, onReport, onChanged }: { s: McpServer; keys: MuskKey[]; onReport: (r: McpReport) => void; onChanged: (message?: string) => Promise<void> }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ url: string; token: string; auth: Auth; apiKeyId: string } | null>(null);
  const key = s.apiKeyId === null ? undefined : keys.find((k) => k.id === s.apiKeyId);
  const startEdit = () =>
    setEditing({
      url: s.url,
      token: "",
      auth: s.apiKeyId !== null ? "key" : s.hasToken ? "token" : "none",
      apiKeyId: s.apiKeyId ?? keys.find((k) => k.revokedAt === null && k.mcpEnabled)?.id ?? "",
    });
  const [err, setErr] = useState("");

  const sync = async () => {
    setErr("");
    setBusy(true);
    const r = await syncMcpServer(s.id);
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    onReport(r.data.report);
    await onChanged();
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const url = editing.url.trim();
    const token = editing.token.trim();
    if (!/^https?:\/\//i.test(url)) return setErr("La dirección debe empezar por https://");
    if (editing.auth === "token" && /\s/.test(token)) return setErr("El token no puede tener espacios.");
    if (editing.auth === "key" && !editing.apiKeyId) return setErr("Elige una API key con MCP encendido.");
    const auth =
      editing.auth === "key"
        ? editing.apiKeyId !== s.apiKeyId || s.paused
          ? { apiKeyId: editing.apiKeyId }
          : {}
        : editing.auth === "token"
          ? token
            ? { token }
            : s.apiKeyId !== null
              ? null
              : {}
          : s.hasToken || s.apiKeyId !== null
            ? { token: null }
            : {};
    if (auth === null) return setErr("Escribe el token propio que debe recibir tu servidor.");
    const patch = { ...(url !== s.url ? { url } : {}), ...auth };
    if (Object.keys(patch).length === 0) return setEditing(null);
    setErr("");
    setBusy(true);
    const r = await updateMcpServer(s.id, patch);
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setEditing(null);
    onReport(r.data.report);
    await onChanged();
  };

  return (
    <article className="glass panel" aria-label={`Servidor MCP ${s.slug}`}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <code className="secret text-[15px] font-semibold">{s.slug}</code>
          <span className="pill" data-s={s.paused ? "suspended" : "approved"}>
            {s.paused ? "En pausa" : "Conectado"}
          </span>
          <span className="text-xs text-subtle">
            {s.apiKeyId !== null ? `con la API key «${key?.label ?? "…"}»` : s.hasToken ? "con token propio" : "sin token"}
            {s.protocolVersion ? ` · MCP ${s.protocolVersion}` : ""}
            {s.syncedAt ? ` · leído ${fmtAgo(s.syncedAt)}` : ""}
          </span>
        </p>
        <p className="secret mt-1.5 truncate text-[13px] text-subtle">{s.url}</p>
        {s.paused && (
          <p className="mt-1.5 text-[13px] text-danger">
            Su API key está revocada o tiene MCP apagado: Musk no llama sus herramientas. Enciende MCP en la key o elige otra.
          </p>
        )}
      </div>

      {editing ? (
        <form className="mt-3 grid gap-3 rounded-2xl border border-line bg-[var(--glass-solid)] p-4" onSubmit={save} noValidate aria-label={`Cambiar ${s.slug}`}>
          <Field label="Dirección del servidor">
            {({ id, describedBy }) => (
              <input id={id} aria-describedby={describedBy} className="input !py-2" value={editing.url} onChange={(e) => setEditing({ ...editing, url: e.target.value })} />
            )}
          </Field>
          <AuthPicker
            keys={keys}
            auth={editing.auth}
            apiKeyId={editing.apiKeyId}
            token={editing.token}
            tokenHint={s.apiKeyId === null && s.hasToken ? "Déjalo vacío para conservar el actual." : undefined}
            onChange={(patch) => setEditing({ ...editing, ...patch })}
          />
          <p className="text-[13px] text-subtle">Al guardar volvemos a leer las herramientas con los datos nuevos. Si no podemos leerlas, no cambia nada.</p>
          <div className="flex flex-wrap gap-2">
            <button className="cbtn cbtn--primary !h-8" type="submit" disabled={busy}>
              {busy ? "Leyendo…" : "Guardar"}
            </button>
            <button className="cbtn !h-8" type="button" onClick={() => setEditing(null)} disabled={busy}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="cbtn !h-8" onClick={() => void sync()} disabled={busy}>
            {busy ? "Leyendo…" : "Leer herramientas de nuevo"}
          </button>
          <button className="cbtn !h-8" onClick={startEdit} disabled={busy}>
            Cambiar dirección o acceso
          </button>
          {sure ? (
            <span className="flex items-center gap-2 text-sm">
              ¿Desconectar? También se borran sus skills.
              <button
                className="cbtn cbtn--danger !h-8"
                onClick={() => {
                  setSure(false);
                  void deleteMcpServer(s.id).then((r) => (r.ok ? onChanged(`Desconectamos «${s.slug}» y borramos sus skills.`) : setErr(r.message)));
                }}
              >
                Sí
              </button>
              <button className="cbtn !h-8" onClick={() => setSure(false)}>
                No
              </button>
            </span>
          ) : (
            <button className="cbtn !h-8" onClick={() => setSure(true)} disabled={busy}>
              Desconectar
            </button>
          )}
        </div>
      )}
      {err && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      )}
    </article>
  );
}

/** How Musk signs in to the server: one of the company's Musk API keys, a token of its own, or none. */
function AuthPicker({
  keys,
  auth,
  apiKeyId,
  token,
  tokenHint,
  onChange,
}: {
  keys: MuskKey[];
  auth: Auth;
  apiKeyId: string;
  token: string;
  tokenHint?: string;
  onChange: (patch: { auth?: Auth; apiKeyId?: string; token?: string }) => void;
}) {
  const group = useId();
  const live = keys.filter((k) => k.revokedAt === null);
  const usable = live.filter((k) => k.mcpEnabled);
  const options: [Auth, string][] = [
    ...(keysFromBackend() ? ([["key", "Mi API key de Musk"]] as [Auth, string][]) : []),
    ["token", "Un token propio"],
    ["none", "Sin token"],
  ];
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">¿Con qué entra Musk a tu servidor?</legend>
      <div className="flex flex-wrap gap-3">
        {options.map(([value, text]) => (
          <label key={value} className="flex items-center gap-2 text-sm">
            <input type="radio" name={group} checked={auth === value} onChange={() => onChange({ auth: value })} />
            {text}
          </label>
        ))}
      </div>
      {auth === "key" &&
        (usable.length > 0 ? (
          <Field label="API key" hint="Musk envía esta misma key como Authorization: Bearer. Tu servidor MCP la valida igual que tu API.">
            {({ id, describedBy }) => (
              <select id={id} aria-describedby={describedBy} className="input !py-2.5" value={apiKeyId} onChange={(e) => onChange({ apiKeyId: e.target.value })}>
                {usable.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label} ({k.prefix}…{k.last4})
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <p className="text-[13px] text-muted">
            {live.length > 0
              ? "Ninguna de tus API keys tiene MCP encendido. Enciéndelo en Integraciones → API keys y vuelve aquí."
              : "Aún no tienes API keys. Crea una en Integraciones → API keys y enciende MCP."}
          </p>
        ))}
      {auth === "token" && (
        <Field label="Token" hint={tokenHint ?? "Lo enviamos como Authorization: Bearer en cada llamada. Se guarda cifrado y no se vuelve a mostrar."}>
          {({ id, describedBy }) => (
            <input id={id} aria-describedby={describedBy} type="password" autoComplete="off" className="input !py-2.5" value={token} onChange={(e) => onChange({ token: e.target.value })} />
          )}
        </Field>
      )}
    </fieldset>
  );
}
