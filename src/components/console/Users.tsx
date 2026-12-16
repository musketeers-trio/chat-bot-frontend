"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/lib/auth";
import { createTeamUser, listUsers, resetUserPassword, setUserDisabled, type UserRow } from "@/lib/users";
import { Field, fmtDate } from "./ui";

/** User management for the Maker team: who has an account, new team accounts, passwords, on/off. */
export function Users() {
  const session = useSession();
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Bumping `version` re-reads the list (after every change).
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    void listUsers().then((r) => {
      if (!alive) return;
      if (r.ok) {
        setRows(r.data);
        setError("");
      } else setError(r.message);
    });
    return () => {
      alive = false;
    };
  }, [version]);

  const changed = (message: string) => {
    setNotice(message);
    setError("");
    setVersion((v) => v + 1);
  };

  return (
    <div className="grid gap-5">
      <NewTeamUser onCreated={(email) => changed(`Cuenta creada para ${email}.`)} />

      {notice && (
        <p role="status" className="rise rounded-2xl border border-line bg-[var(--glass-solid)] px-4 py-3 text-sm">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rise rounded-2xl border border-[var(--danger,#e5484d)] bg-[var(--glass-solid)] px-4 py-3 text-sm">
          {error}
        </p>
      )}

      <section className="glass panel" aria-label="Usuarios">
        <h2 className="text-lg font-semibold">Usuarios</h2>
        <p className="mt-1 text-sm text-muted">Todas las cuentas de la plataforma. Una cuenta desactivada deja de funcionar de inmediato.</p>
        {rows === null && !error && <p className="py-8 text-center text-sm text-muted">Cargando…</p>}
        {rows && rows.length === 0 && <p className="py-8 text-center text-sm text-muted">Todavía no hay usuarios.</p>}
        <ul className="mt-2">
          {rows?.map((u) => (
            <UserLine
              key={u.id}
              u={u}
              mine={!!session && u.email.toLowerCase() === session.email.toLowerCase()}
              onDone={changed}
              onError={(m) => {
                setError(m);
                setNotice("");
              }}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

function NewTeamUser({ onCreated }: { onCreated: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && password.length >= 8 && password.length <= 128;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setErr("");
    const r = await createTeamUser(email, password);
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    onCreated(email.trim());
    setEmail("");
    setPassword("");
  };

  return (
    <section className="glass panel" aria-label="Nuevo usuario del equipo">
      <h2 className="text-lg font-semibold">Nuevo usuario del equipo</h2>
      <p className="mt-1 text-sm text-muted">Crea una cuenta con acceso a este panel de administración. Las empresas se registran solas.</p>
      <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={submit}>
        <Field label="Correo">
          {({ id }) => <input id={id} type="email" autoComplete="off" className="input !py-2.5" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field label="Contraseña" hint="Entre 8 y 128 caracteres." {...(err ? { error: err } : {})}>
          {({ id, describedBy }) => (
            <input id={id} aria-describedby={describedBy} type="password" autoComplete="new-password" className="input !py-2.5" value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
        </Field>
        <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={!valid || busy}>
          {busy ? "Creando…" : "Crear cuenta"}
        </button>
      </form>
    </section>
  );
}

function UserLine({ u, mine, onDone, onError }: { u: UserRow; mine: boolean; onDone: (message: string) => void; onError: (message: string) => void }) {
  const [mode, setMode] = useState<"idle" | "password" | "confirm">("idle");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    setBusy(true);
    const r = await setUserDisabled(u.id, !u.disabled);
    setBusy(false);
    setMode("idle");
    if (r.ok) onDone(u.disabled ? `Reactivaste la cuenta de ${u.email}.` : `Desactivaste la cuenta de ${u.email}.`);
    else onError(r.message);
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8 || busy) return;
    setBusy(true);
    const r = await resetUserPassword(u.id, password);
    setBusy(false);
    if (r.ok) {
      setPassword("");
      setMode("idle");
      onDone(`Nueva contraseña guardada para ${u.email}. Compártesela por un canal seguro.`);
    } else onError(r.message);
  };

  return (
    <li className="border-t border-line py-3 first:border-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium">
            {u.email}
            {mine && <span className="ml-2 text-sm text-subtle">(tú)</span>}
          </p>
          <p className="text-[13px] text-muted">
            {u.role === "super" ? "Equipo Maker" : `Empresa · ${u.companyName ?? "sin nombre"}`} · desde {fmtDate(u.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="pill" data-s={u.disabled ? "revoked" : "approved"}>
            {u.disabled ? "Desactivada" : "Activa"}
          </span>
          {mode === "confirm" ? (
            <span className="flex items-center gap-2 text-sm">
              {u.disabled ? "¿Reactivar?" : "¿Desactivar?"}
              <button className={`cbtn !h-8 ${u.disabled ? "" : "cbtn--danger"}`} disabled={busy} onClick={toggle}>
                Sí
              </button>
              <button className="cbtn !h-8" onClick={() => setMode("idle")}>
                No
              </button>
            </span>
          ) : (
            <>
              <button className="cbtn !h-8" onClick={() => setMode(mode === "password" ? "idle" : "password")} aria-expanded={mode === "password"}>
                Contraseña
              </button>
              {!mine && (
                <button className="cbtn !h-8" onClick={() => setMode("confirm")}>
                  {u.disabled ? "Reactivar" : "Desactivar"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {mode === "password" && (
        <form className="rise mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={reset}>
          <input
            aria-label={`Nueva contraseña para ${u.email}`}
            placeholder="Nueva contraseña (mínimo 8 caracteres)"
            type="password"
            autoComplete="new-password"
            autoFocus
            className="input !py-2.5 flex-1"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={password.length < 8 || password.length > 128 || busy}>
            Guardar
          </button>
          <button className="cbtn" type="button" onClick={() => (setPassword(""), setMode("idle"))}>
            Cancelar
          </button>
        </form>
      )}
    </li>
  );
}
