"use client";

import { useRef, useState } from "react";
import { changeMyPassword } from "@/lib/users";
import { IconKey } from "../icons";
import { Field } from "./ui";

/** A button (the key in the header, or a "Cambiar" button inside a profile row) that opens a dialog to change one's own password. Both consoles use it. */
export function ChangePassword({ variant = "tool" }: { variant?: "tool" | "row" }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);

  const close = () => {
    dialog.current?.close();
    setCurrent("");
    setNext("");
    setAgain("");
    setErr("");
    setDone(false);
  };
  const mismatch = again.length > 0 && next !== again;
  const valid = current.length > 0 && next.length >= 8 && next.length <= 128 && next === again;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setErr("");
    const r = await changeMyPassword(current, next);
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setCurrent("");
    setNext("");
    setAgain("");
    setDone(true);
  };

  return (
    <>
      {variant === "row" ? (
        <button type="button" onClick={() => dialog.current?.showModal()} className="cbtn glass-pill" aria-label="Cambiar mi contraseña">
          Cambiar
        </button>
      ) : (
        <button
          type="button"
          onClick={() => dialog.current?.showModal()}
          className="tool"
          aria-label="Cambiar mi contraseña"
          data-tip="Cambiar mi contraseña"
          data-tip-pos="bottom"
        >
          <IconKey />
        </button>
      )}
      <dialog ref={dialog} onClose={close} aria-labelledby="pw-title" className="glass panel m-auto w-[min(92vw,26rem)] rounded-3xl p-6 text-fg backdrop:bg-black/50">
        <h2 id="pw-title" className="text-lg font-semibold">
          Cambiar mi contraseña
        </h2>
        {!process.env.NEXT_PUBLIC_API_URL && (
          <p className="mt-1 text-xs text-subtle">Copia de demostración: aquí la contraseña no se guarda de verdad. Con el backend sí.</p>
        )}
        {done ? (
          <>
            <p role="status" className="mt-3 text-[15px]">
              Listo, tu contraseña quedó actualizada.
            </p>
            <button className="cbtn cbtn--primary glass-pill mt-5" onClick={close}>
              Cerrar
            </button>
          </>
        ) : (
          <form className="mt-4 grid gap-3" onSubmit={submit}>
            <Field label="Contraseña actual" {...(err === "La contraseña actual no es correcta." ? { error: err } : {})}>
              {({ id, describedBy }) => (
                <input id={id} aria-describedby={describedBy} type="password" autoComplete="current-password" autoFocus className="input !py-2.5" value={current} onChange={(e) => setCurrent(e.target.value)} />
              )}
            </Field>
            <Field label="Contraseña nueva" hint="Entre 8 y 128 caracteres.">
              {({ id, describedBy }) => (
                <input id={id} aria-describedby={describedBy} type="password" autoComplete="new-password" className="input !py-2.5" value={next} onChange={(e) => setNext(e.target.value)} />
              )}
            </Field>
            <Field label="Repite la contraseña nueva" {...(mismatch ? { error: "No coinciden." } : {})}>
              {({ id, describedBy }) => (
                <input id={id} aria-describedby={describedBy} type="password" autoComplete="new-password" className="input !py-2.5" value={again} onChange={(e) => setAgain(e.target.value)} />
              )}
            </Field>
            {err && err !== "La contraseña actual no es correcta." && (
              <p role="alert" className="text-[13px] text-danger">
                {err}
              </p>
            )}
            <div className="mt-1 flex gap-2">
              <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={!valid || busy}>
                {busy ? "Guardando…" : "Guardar"}
              </button>
              <button className="cbtn" type="button" onClick={close}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
