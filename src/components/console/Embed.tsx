"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { apiBaseUrl, apiIsLive } from "@/lib/api";
import { backendSnippet, copyText, mintEndpoint, CHAT_ORIGIN_PLACEHOLDER, RESPONSE_EXAMPLE, widgetSnippet, type BackendSnippetKind } from "@/lib/embed-snippets";
import { goToPanel } from "@/lib/panel-nav";
import { EmbedSettings } from "./EmbedSettings";
import { Tabs } from "./ui";

/** A code block with a copy button. `disabled` shows the text but blocks copying (feature not shipped). */
function CodeBlock({ code, label, disabled = false }: { code: string; label: string; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    const ok = await copyText(code, typeof navigator === "undefined" ? undefined : navigator.clipboard);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  };

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] text-subtle">{label}</p>
        <button type="button" className="cbtn !h-8" onClick={copy} disabled={disabled} aria-label={`Copiar: ${label}`}>
          {state === "copied" ? "Copiado" : state === "failed" ? "No se pudo copiar" : "Copiar"}
        </button>
      </div>
      <pre tabIndex={0} aria-label={label} className="secret mt-2 overflow-x-auto rounded-2xl border border-line bg-[var(--glass-solid)] p-4 text-[12.5px] leading-relaxed" data-disabled={disabled}>
        <code>{code}</code>
      </pre>
      <p role="status" className="sr-only">
        {state === "copied" ? "Copiado al portapapeles" : state === "failed" ? "No se pudo copiar" : ""}
      </p>
    </div>
  );
}

/** One read-only value with its own copy button (for settings a host admin pastes into their platform). */
function ValueRow({ label, value, hint, disabled = false }: { label: string; value: string; hint: string; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    const ok = await copyText(value, typeof navigator === "undefined" ? undefined : navigator.clipboard);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  };
  return (
    <div className="mt-3">
      <p className="text-[13px] font-medium">{label}</p>
      <div className="mt-1 flex items-center gap-2">
        <code tabIndex={0} aria-label={label} className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-line bg-[var(--glass-solid)] px-3 py-2 text-[12.5px] whitespace-nowrap">
          {value}
        </code>
        <button type="button" className="cbtn !h-8 shrink-0" onClick={copy} disabled={disabled} aria-label={`Copiar: ${label}`}>
          {state === "copied" ? "Copiado" : state === "failed" ? "No se pudo copiar" : "Copiar"}
        </button>
      </div>
      <p className="mt-1 text-[12.5px] text-subtle">{hint}</p>
      <p role="status" className="sr-only">
        {state === "copied" ? "Copiado al portapapeles" : state === "failed" ? "No se pudo copiar" : ""}
      </p>
    </div>
  );
}

const CAN_DO = [
  "Crear conversaciones y listar las suyas",
  "Enviar mensajes y leer las respuestas",
  "Leer sus ejecuciones y las aprobaciones pendientes",
  "Cancelar una ejecución",
];

const CHECKLIST = [
  "La key vive solo en tu servidor: nunca en el navegador, en el HTML ni en el código del front.",
  "Pide un token nuevo por cada sesión de la persona; dura 15 minutos y no hay refresh token.",
  "No guardes el token ni lo escribas en logs: entrégalo solo al navegador de esa persona.",
  "Un token por persona: usa tu propio id (`external_id`) y no compartas tokens entre personas.",
];

/** This app's own origin (it serves the loader and the chat page); a placeholder while rendering on the server. */
const originNow = () => window.location.origin;

export function Embed({ companyId }: { companyId?: string }) {
  const origin = useSyncExternalStore(
    () => () => undefined,
    originNow,
    () => undefined,
  );
  const [kind, setKind] = useState<BackendSnippetKind>("curl");
  const base = apiBaseUrl();

  return (
    <div className="flex flex-col gap-5">
      <section className="glass panel rise" aria-labelledby="embed-flow">
        <h2 id="embed-flow" className="text-lg font-semibold">
          Muestra a Musk dentro de tu plataforma
        </h2>
        <p className="mt-1 text-sm text-muted">Tú no construyes un chat. Solo haces una llamada desde tu servidor y nosotros ponemos el resto.</p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm">
          <li>Tu servidor hace <b>una</b> llamada con tu key y recibe un token de corta vida para la persona que usa tu sitio.</li>
          <li>Tu página le entrega ese token al widget del chat.</li>
          <li>El bot, sus skills, la memoria y quién está hablando viven de nuestro lado. No tienes que construir nada más.</li>
        </ol>
      </section>

      <section className="glass panel" aria-labelledby="embed-values">
        <h2 id="embed-values" className="text-lg font-semibold">
          Datos de conexión
        </h2>
        <p className="mt-1 text-sm text-muted">Los valores que pegas en tu plataforma. Ninguno es secreto; la key de tu empresa se muestra una sola vez al crearla en Keys.</p>
        <ValueRow label="URL base de la API" value={base} disabled={!apiIsLive()} hint={apiIsLive() ? "Tu servidor la usa para pedir el token (paso 1)." : "Todavía es una URL de ejemplo: falta configurar la del backend."} />
        <ValueRow label="URL del chat" value={origin ?? CHAT_ORIGIN_PLACEHOLDER} disabled={!origin} hint="De aquí se carga embed.js y el chat (paso 2)." />
        <ValueRow label="ID de la empresa" value={companyId ?? ""} disabled={!companyId} hint="Es el valor de company en MuskChat.init. No es un secreto." />
      </section>

      <EmbedSettings />

      <section className="glass panel" aria-labelledby="embed-step1">
        <h2 id="embed-step1" className="text-lg font-semibold">
          Paso 1 · Desde tu servidor: pide el token
        </h2>
        <p className="mt-1 text-sm text-muted">
          Esta llamada ya funciona hoy. Usa la key de tu empresa: se muestra una sola vez al crearla en{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => goToPanel({ s: "keys" })}>
            Keys
          </button>
          . Aquí usamos <code>mk_live_XXXXXXXX</code> como ejemplo; la real nunca debe llegar al navegador.
        </p>
        {!apiIsLive() && <p className="mt-2 text-[13px] text-subtle">La URL es de ejemplo hasta que se configure la del backend.</p>}

        <div className="mt-3">
          <Tabs
            label="Lenguaje del ejemplo"
            value={kind}
            onChange={setKind}
            tabs={[
              { id: "curl", label: "curl" },
              { id: "node", label: "Node (fetch)" },
            ]}
          />
        </div>
        <div role="tabpanel" aria-label={kind === "curl" ? "Ejemplo con curl" : "Ejemplo con Node"}>
          <CodeBlock code={backendSnippet(kind, base)} label={`POST ${mintEndpoint(base)}`} />
        </div>

        <h3 className="mt-5 text-[15px] font-semibold">Qué enviar</h3>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>
            <code>external_id</code>: tu propio id de la persona, de 1 a 128 caracteres.
          </li>
          <li>
            <code>attributes</code> (opcional): hasta 16 entradas, sin anidar. Clave de hasta 64 caracteres; valor texto de hasta 256, número o booleano. Los atributos solo se envían en esta llamada, nunca desde el navegador.
          </li>
        </ul>

        <h3 className="mt-5 text-[15px] font-semibold">Respuesta 201</h3>
        <CodeBlock code={RESPONSE_EXAMPLE} label="Respuesta de ejemplo" />
        <p className="mt-2 text-sm text-muted">
          El token dura 15 minutos y no hay refresh token: cuando esté por vencer, tu servidor pide uno nuevo. Entrégalo solo al navegador de esa persona y no lo registres en logs.
        </p>

        <h3 className="mt-5 text-[15px] font-semibold">Errores</h3>
        <p className="mt-1 text-sm text-muted">
          Forma: <code>{`{ "error": { "code", "message", "details" }, "meta": { "request_id" } }`}</code>
        </p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>
            <b>401</b> <code>UNAUTHENTICATED</code>: key ausente, inválida o revocada.
          </li>
          <li>
            <b>404</b>: usaste la key compartida de la consola o un token de persona en lugar de la key de tu empresa.
          </li>
          <li>
            <b>422</b> <code>VALIDATION_FAILED</code>: <code>details.fields</code> indica <code>end_user.external_id</code> o <code>end_user.attributes</code>.
          </li>
        </ul>
      </section>

      <section className="glass panel" aria-labelledby="embed-step2">
        <h2 id="embed-step2" className="text-lg font-semibold">
          Paso 2 · En tu página: carga el widget
        </h2>
        <p className="mt-1 text-sm text-muted">
          Pega este código en tu página. El widget pide el token a tu servidor con <code>getToken</code> (el del paso 1) y se lo entrega al chat con <code>postMessage</code>, nunca en la URL: el token vive solo en memoria.
        </p>
        <CodeBlock code={widgetSnippet(origin, companyId)} label="Código del widget" />
        <h3 className="mt-5 text-[15px] font-semibold">Cómo funciona</h3>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>
            <code>company</code>: el id de tu empresa (no es un secreto).
          </li>
          <li>
            <code>getToken</code>: devuelve <code>&quot;eu_…&quot;</code> o <code>{`{ token, expires_at }`}</code>. Se llama al abrir el chat y otra vez antes de que venza (cada 15 minutos).
          </li>
          <li>
            <code>container</code> (opcional): un elemento de tu página para mostrar el chat integrado en lugar del botón flotante.
          </li>
          <li>
            Solo los <b>orígenes permitidos</b> de tu empresa (<code>https://tu-sitio.com</code>) pueden mostrar el chat dentro de un iframe y entregarle el token. Se guardan por empresa con <code>PUT /company/embed</code>; sin ellos el chat no se muestra.
          </li>
        </ul>
      </section>

      <section className="glass panel" aria-labelledby="embed-can">
        <h2 id="embed-can" className="text-lg font-semibold">
          Qué puede hacer la persona
        </h2>
        <p className="mt-1 text-sm text-muted">Con ese token, el chat puede:</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
          {CAN_DO.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">Solo ve sus propias conversaciones, nunca las de otra persona. Aprobar una acción sensible lo decide tu empresa, no la persona: el chat le muestra «esperando aprobación».</p>
      </section>

      <section className="glass panel" aria-labelledby="embed-sec">
        <h2 id="embed-sec" className="text-lg font-semibold">
          Seguridad
        </h2>
        <ul className="mt-1.5 list-disc space-y-1.5 pl-5 text-sm">
          {CHECKLIST.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
