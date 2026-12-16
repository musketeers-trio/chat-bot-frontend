"use client";

import { useEffect, useId, useRef, useState } from "react";
import { addOrigin, loadEmbedSettings, MAX_GREETING, saveEmbedSettings, THEMES, type EmbedSettings as Settings, type EmbedTheme } from "@/lib/embed-settings";
import { Field } from "./ui";

/** Where the company's chat may be shown, its theme and its greeting. Saved with PUT /company/embed. */
export function EmbedSettings({ onSites }: { onSites?: (count: number) => void } = {}) {
  const [saved, setSaved] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [origin, setOrigin] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState<"loading" | "idle" | "saving" | "saved" | "failed">("loading");
  const themeName = useId();
  const alive = useRef(true);
  useEffect(() => {
    if (saved) onSites?.(saved.allowedOrigins.length);
  }, [saved, onSites]);

  useEffect(() => {
    alive.current = true;
    void loadEmbedSettings().then((r) => {
      if (!alive.current) return;
      if (r.ok) {
        setSaved(r.data);
        setDraft(r.data);
        setState("idle");
      } else {
        setError(r.message);
        setState("failed");
      }
    });
    return () => {
      alive.current = false;
    };
  }, []);

  if (!draft) {
    return (
      <section className="glass panel" aria-labelledby="embed-where">
        <h2 id="embed-where" className="text-lg font-semibold">
          ¿En qué páginas quieres a Maker?
        </h2>
        <p role={state === "failed" ? "alert" : "status"} className={`mt-2 text-sm ${state === "failed" ? "text-danger" : "text-muted"}`}>
          {state === "failed" ? error : "Cargando…"}
        </p>
      </section>
    );
  }

  const dirty = JSON.stringify({ ...draft, updatedAt: null }) !== JSON.stringify({ ...saved, updatedAt: null });
  const set = (patch: Partial<Settings>) => {
    setDraft({ ...draft, ...patch });
    setState("idle");
    setError("");
  };
  const add = () => {
    const r = addOrigin(draft.allowedOrigins, origin);
    if (!r.ok) return setError(r.message);
    set({ allowedOrigins: r.origins });
    setOrigin("");
  };
  const save = async () => {
    setState("saving");
    setError("");
    const r = await saveEmbedSettings(draft);
    if (!alive.current) return;
    if (r.ok) {
      setSaved(r.data);
      setDraft(r.data);
      setState("saved");
    } else {
      setError(r.message);
      setState("failed");
    }
  };

  return (
    <section className="glass panel" aria-labelledby="embed-where">
      <h2 id="embed-where" className="text-lg font-semibold">
        ¿En qué páginas quieres a Maker?
      </h2>
      <p className="mt-1 text-sm text-muted">
        Escribe la dirección de tu sitio tal como la ves arriba en el navegador, por ejemplo <b>https://www.mitienda.com</b>, y pulsa «Añadir». Si tienes varios sitios (tienda, blog, intranet), añade cada uno. Maker solo aparecerá en los que pongas aquí: es una protección para que nadie más lo use.
      </p>

      <div className="mt-4 grid gap-5">
        <div>
          <p className="mb-1.5 text-sm font-medium">Tus sitios</p>
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Añadir un sitio"
              aria-invalid={error && state !== "failed" ? true : undefined}
              className="input !h-10 !w-auto min-w-[240px] flex-1 !py-2"
              value={origin}
              onChange={(e) => (setOrigin(e.target.value), setError(""))}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
              placeholder="https://app.tu-empresa.com"
              autoCapitalize="none"
              spellCheck={false}
            />
            <button type="button" className="cbtn !h-10 !px-4 !text-sm" onClick={add}>
              Añadir
            </button>
          </div>
          {draft.allowedOrigins.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-2" aria-label="Sitios elegidos">
              {draft.allowedOrigins.map((o) => (
                <li key={o} className="flex items-center gap-1 rounded-full border border-line px-3 py-1 text-sm">
                  {o}
                  <button type="button" className="px-1 text-muted hover:text-[var(--fg)]" aria-label={`Quitar ${o}`} onClick={() => set({ allowedOrigins: draft.allowedOrigins.filter((x) => x !== o) })}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[13px] text-subtle">Todavía no elegiste ninguno: el chat no aparecerá en ninguna página.</p>
          )}
        </div>

        <Field label="Mensaje de bienvenida" hint={`Lo primero que lee tu cliente al abrir el chat. Es opcional (hasta ${MAX_GREETING} letras).`}>
          {({ id, describedBy }) => <input id={id} aria-describedby={describedBy} className="input !py-2.5" maxLength={MAX_GREETING} value={draft.greeting} onChange={(e) => set({ greeting: e.target.value })} />}
        </Field>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Colores del chat</legend>
          <div className="flex flex-wrap gap-2">
            {THEMES.map((t) => (
              <label key={t.id} className="flex cursor-pointer items-center gap-2 rounded-full border border-line px-4 py-1.5 text-sm has-[:checked]:bg-[var(--fg)] has-[:checked]:text-[var(--bg)] has-[:focus-visible]:outline-2">
                <input type="radio" name={themeName} className="sr-only" checked={draft.theme === t.id} onChange={() => set({ theme: t.id as EmbedTheme })} />
                {t.label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" className="cbtn cbtn--primary glass-pill" onClick={save} disabled={!dirty || state === "saving"}>
          {state === "saving" ? "Guardando…" : "Guardar"}
        </button>
        <p role="status" className={`text-sm ${state === "failed" || error ? "text-danger" : "text-muted"}`}>
          {state === "saved" ? "Guardado." : error}
        </p>
      </div>
    </section>
  );
}
