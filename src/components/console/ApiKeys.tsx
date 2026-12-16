"use client";

import { useCallback, useEffect, useState } from "react";
import { createKey, listKeys, revokeKey, updateKey, type MuskKey } from "@/lib/keys";

/**
 * The company's Musk API keys, from the backend. One key for both directions, with two switches:
 * API (your app calls Musk with it) and MCP (Musk sends it as the token to your MCP servers).
 */
export function ApiKeysPanel({ onSecret }: { onSecret: (s: { secret: string; label: string }) => void }) {
  const [keys, setKeys] = useState<MuskKey[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const refresh = useCallback(async () => {
    const r = await listKeys();
    if (r.ok) {
      setKeys(r.data);
      setLoadError("");
    } else setLoadError(r.message);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the list lives on the server; this loads it when the panel opens
    void refresh();
  }, [refresh]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setBusy(true);
    setErr("");
    const r = await createKey(label);
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setLabel("");
    onSecret({ secret: r.data.secret, label: r.data.key.label });
  };

  return (
    <section className="glass panel" aria-label="API keys">
      <h2 className="text-lg font-semibold">API keys</h2>
      <p className="mt-1 text-sm text-muted">
        Una sola key sirve en las dos direcciones: con <strong>API</strong> encendida, tu app le habla a Musk; con <strong>MCP</strong> encendida, Musk usa esa misma key para entrar a tu servidor MCP. Se muestra completa solo al crearla.
      </p>
      <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={create}>
        <input aria-label="Nombre de la nueva key" placeholder="Nombre, por ejemplo Producción" className="input !py-2.5 flex-1" value={label} onChange={(e) => setLabel(e.target.value)} />
        <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={!label.trim() || busy}>
          {busy ? "Creando…" : "Crear key"}
        </button>
      </form>
      {err && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      )}
      <div className="mt-3">
        {loadError && <p className="text-sm text-danger">{loadError}</p>}
        {keys === null && !loadError && <p className="py-6 text-center text-sm text-muted">Cargando…</p>}
        {keys?.length === 0 && <p className="py-6 text-center text-sm text-muted">Aún no tienes keys.</p>}
        {keys?.map((k) => (
          <KeyRow key={k.id} k={k} onChanged={refresh} />
        ))}
      </div>
    </section>
  );
}

function KeyRow({ k, onChanged }: { k: MuskKey; onChanged: () => Promise<void> }) {
  const [sure, setSure] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const [err, setErr] = useState("");
  const live = k.revokedAt === null;

  const change = async (changes: { apiEnabled?: boolean; mcpEnabled?: boolean; secret?: string }) => {
    setErr("");
    const r = await updateKey(k.id, changes);
    if (!r.ok) return setErr(r.message);
    setPasting(false);
    setPasted("");
    await onChanged();
  };

  const toggleMcp = () => {
    if (!k.mcpEnabled && !k.mcpReady) return setPasting(true);
    void change({ mcpEnabled: !k.mcpEnabled });
  };

  return (
    <div className="border-t border-line py-3 first:border-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium">{k.label}</p>
          <p className="secret text-[13px] text-muted">
            {k.prefix}…{k.last4} · {k.createdBy === "super" ? "emitida por Musk" : "creada por ti"}
          </p>
        </div>
        {!live ? (
          <span className="pill" data-s="revoked">
            Revocada
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Toggle label="API" hint="Tu app le habla a Musk con esta key" on={k.apiEnabled} onToggle={() => void change({ apiEnabled: !k.apiEnabled })} />
            <Toggle label="MCP" hint="Musk entra a tu servidor MCP con esta key" on={k.mcpEnabled} onToggle={toggleMcp} />
            {sure ? (
              <span className="flex items-center gap-2 text-sm">
                ¿Revocar? Deja de funcionar para API y MCP.
                <button
                  className="cbtn cbtn--danger !h-8"
                  onClick={() => {
                    setSure(false);
                    void revokeKey(k.id).then((r) => (r.ok ? onChanged() : setErr(r.message)));
                  }}
                >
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
        )}
      </div>
      {pasting && (
        <form
          className="mt-3 grid gap-2 rounded-2xl border border-line bg-[var(--glass-solid)] p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (pasted.trim()) void change({ mcpEnabled: true, secret: pasted });
          }}
        >
          <p className="text-[13.5px] text-muted">
            Esta key se creó antes de que Musk guardara una copia. Pégala una vez (la misma que ya tienes en tu app) para que Musk pueda enviarla a tu servidor MCP. Se guarda cifrada.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input type="password" autoComplete="off" aria-label={`Pega la key ${k.label}`} placeholder={`${k.prefix}…${k.last4}`} className="input !py-2 flex-1" value={pasted} onChange={(e) => setPasted(e.target.value)} />
            <button className="cbtn cbtn--primary !h-9" type="submit" disabled={!pasted.trim()}>
              Encender MCP
            </button>
            <button className="cbtn !h-9" type="button" onClick={() => (setPasting(false), setPasted(""))}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {err && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      )}
    </div>
  );
}

function Toggle({ label, hint, on, onToggle }: { label: string; hint: string; on: boolean; onToggle: () => void }) {
  return (
    <label className="flex items-center gap-2 text-sm" title={hint}>
      <button type="button" role="switch" aria-checked={on} aria-label={`${label}: ${hint}`} onClick={onToggle} className="switch" data-on={on}>
        <span />
      </button>
      {label}
    </label>
  );
}
