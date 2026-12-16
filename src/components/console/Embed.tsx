"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { apiBaseUrl, apiIsLive } from "@/lib/api";
import { backendSnippet, copyText, handoffMessage, mintEndpoint, CHAT_ORIGIN_PLACEHOLDER, COMPANY_ID_PLACEHOLDER, RESPONSE_EXAMPLE, widgetSnippet, type BackendSnippetKind } from "@/lib/embed-snippets";
import { goToPanel } from "@/lib/panel-nav";
import { EmbedSettings } from "./EmbedSettings";
import { Tabs } from "./ui";

/** A code block with a copy button. `disabled` shows the text but blocks copying (feature not shipped). */
function CodeBlock({ code, label, disabled = false, wrap = false }: { code: string; label: string; disabled?: boolean; wrap?: boolean }) {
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
      <pre tabIndex={0} aria-label={label} className={`secret mt-2 rounded-2xl border border-line bg-[var(--glass-solid)] p-4 text-[12.5px] leading-relaxed ${wrap ? "whitespace-pre-wrap break-words" : "overflow-x-auto"}`} data-disabled={disabled}>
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
  "Conversar con Maker dentro de tu página, con el aspecto de tu marca.",
  "Retomar sus conversaciones anteriores: cada persona ve solo las suyas, nunca las de otra.",
  "Pedirle cosas que Maker puede hacer en tu aplicación (tus habilidades).",
  "Aprobar o rechazar, en el mismo chat, lo delicado que Maker quiera hacer en su nombre: antes ve la lista de lo que hará.",
  "Cancelar una respuesta que no quiere esperar.",
];

const CARE = [
  "La llave de tu empresa (empieza con mk_live_) es como una contraseña: solo debe vivir en tu servidor, nunca en la página ni en el navegador.",
  "Cada persona recibe un pase temporal que dura 15 minutos y se renueva solo mientras usa tu sitio. No se guarda en ninguna parte.",
  "Un pase por persona: nunca compartas el mismo entre varias.",
  "Cuando Maker quiera hacer algo delicado (por ejemplo un cambio en tu aplicación), el chat le muestra a la persona exactamente qué hará y solo sigue si ella lo aprueba.",
];

const STEPS = [
  { n: 1, title: "Elige dónde aparece", body: "Dinos en qué páginas de tu sitio quieres el chat. Te toma un minuto, aquí mismo." },
  { n: 2, title: "Envía las instrucciones", body: "Copia un mensaje ya escrito y mándaselo a quien programa tu sitio web." },
  { n: 3, title: "Listo", body: "El chat de Maker aparece en tu página y tus clientes ya pueden hablar con él." },
];

/** This app's own origin (it serves the loader and the chat page); a placeholder while rendering on the server. */
const originNow = () => window.location.origin;

/** One thing still to do (or already done) before the chat can work on the site. */
function Check({ done, title, body, action }: { done: boolean; title: string; body: string; action?: { label: string; run: () => void } }) {
  return (
    <li className="flex items-start gap-3 rounded-2xl border border-line px-4 py-3">
      <span aria-hidden className={`mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full text-xs font-bold ${done ? "bg-[var(--accent)] text-white" : "border border-line text-subtle"}`}>
        {done ? "✓" : ""}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium">
          {title}
          <span className="sr-only">{done ? " (listo)" : " (pendiente)"}</span>
        </p>
        <p className="text-[13px] text-muted">{body}</p>
      </div>
      {!done && action && (
        <button type="button" className="cbtn !h-8 flex-none" onClick={action.run}>
          {action.label}
        </button>
      )}
    </li>
  );
}

export function Embed({ companyId, hasKey = false, hasAi = false }: { companyId?: string; hasKey?: boolean; hasAi?: boolean }) {
  const origin = useSyncExternalStore(
    () => () => undefined,
    originNow,
    () => undefined,
  );
  const [kind, setKind] = useState<BackendSnippetKind>("curl");
  const [sites, setSites] = useState<number | null>(null);
  const base = apiBaseUrl();
  const message = handoffMessage({ apiBase: base, chatOrigin: origin ?? CHAT_ORIGIN_PLACEHOLDER, companyId: companyId ?? COMPANY_ID_PLACEHOLDER });

  return (
    <div className="flex flex-col gap-5">
      <section className="glass panel rise" aria-labelledby="embed-flow">
        <h2 id="embed-flow" className="text-lg font-semibold">
          Pon a Maker en tu sitio web
        </h2>
        <p className="mt-1 text-sm text-muted">
          Tus clientes chatean con Maker sin salir de tu página. Tú no construyes nada: nosotros ponemos el chat, sus respuestas y su memoria. Solo eliges dónde aparece y le pasas unas instrucciones a quien programa tu sitio.
        </p>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {STEPS.map((st) => (
            <li key={st.n} className="rounded-2xl border border-line p-4">
              <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-[var(--fg)] text-sm font-semibold text-[var(--bg)]">
                {st.n}
              </span>
              <p className="mt-2 text-[15px] font-semibold">
                <span className="sr-only">Paso {st.n}: </span>
                {st.title}
              </p>
              <p className="mt-1 text-[13px] text-muted">{st.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="glass panel" aria-labelledby="embed-ready">
        <h2 id="embed-ready" className="text-lg font-semibold">
          ¿Qué te falta para empezar?
        </h2>
        <ul className="mt-3 grid gap-2">
          <Check
            done={(sites ?? 0) > 0}
            title="Elegir en qué sitios aparece el chat"
            body={sites === null ? "Revisando…" : sites > 0 ? `Ya elegiste ${sites} ${sites === 1 ? "sitio" : "sitios"}.` : "Sin sitios, el chat no se muestra en ninguna página. Hazlo justo abajo."}
            action={{ label: "Elegir sitios", run: () => document.getElementById("embed-where")?.scrollIntoView({ behavior: "smooth", block: "start" }) }}
          />
          <Check done={hasKey} title="Tener una llave de tu empresa" body={hasKey ? "Ya tienes una llave activa. Tu programador la usará en tu servidor." : "Es lo que permite a tu servidor hablar con Maker. Se crea en Integraciones."} action={{ label: "Crear llave", run: () => goToPanel({ s: "keys" }) }} />
          <Check done={hasAi} title="Conectar tu IA" body={hasAi ? "Tu IA está conectada: Maker ya puede responder." : "Sin ella Maker no puede responder a tus clientes."} action={{ label: "Conectar IA", run: () => goToPanel({ s: "ia" }) }} />
        </ul>
      </section>

      <EmbedSettings onSites={setSites} />

      <section className="glass panel" aria-labelledby="embed-handoff">
        <h2 id="embed-handoff" className="text-lg font-semibold">
          Instrucciones para quien programa tu sitio
        </h2>
        <p className="mt-1 text-sm text-muted">
          No necesitas entenderlo: copia este mensaje y envíaselo a tu programador (por correo o por chat). Ya lleva todo lo que necesita, incluido tu identificador de empresa.
        </p>
        <CodeBlock code={message} label="Mensaje para tu programador" wrap />
      </section>

      <details className="glass panel">
        <summary className="cursor-pointer text-lg font-semibold" id="embed-tech">
          Detalle técnico (para quien programa)
        </summary>
        <p className="mt-2 text-sm text-muted">Lo mismo que dice el mensaje de arriba, con más detalle: los valores, la llamada del servidor y el código de la página.</p>

        <h3 className="mt-5 text-[15px] font-semibold">Datos de conexión</h3>
        <p className="mt-1 text-sm text-muted">Ninguno es secreto. La llave de tu empresa se muestra una sola vez al crearla.</p>
        <ValueRow label="URL base de la API" value={base} disabled={!apiIsLive()} hint={apiIsLive() ? "El servidor la usa para pedir el token." : "Todavía es una URL de ejemplo: falta configurar la del backend."} />
        <ValueRow label="URL del chat" value={origin ?? CHAT_ORIGIN_PLACEHOLDER} disabled={!origin} hint="De aquí se carga embed.js y el chat." />
        <ValueRow label="ID de la empresa" value={companyId ?? ""} disabled={!companyId} hint="Es el valor de company en MuskChat.init." />

        <h3 className="mt-6 text-[15px] font-semibold">En el servidor: pedir el token</h3>
        <p className="mt-1 text-sm text-muted">
          Una llamada por persona y sesión, con la llave de tu empresa (<code>mk_live_XXXXXXXX</code> es solo un ejemplo). La llave real nunca debe llegar al navegador.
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
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>
            <code>external_id</code>: tu propio id de la persona, de 1 a 128 caracteres.
          </li>
          <li>
            <code>attributes</code> (opcional): hasta 16 entradas, sin anidar; clave de hasta 64 caracteres; valor texto de hasta 256, número o booleano. Solo se envían en esta llamada, nunca desde el navegador.
          </li>
          <li>El token dura 15 minutos y no hay refresh token: tu servidor pide uno nuevo antes de que venza. No lo registres en logs.</li>
        </ul>
        <CodeBlock code={RESPONSE_EXAMPLE} label="Respuesta 201 de ejemplo" />
        <h4 className="mt-4 text-sm font-semibold">Errores</h4>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>
            <b>401</b> <code>UNAUTHENTICATED</code>: llave ausente, inválida o revocada.
          </li>
          <li>
            <b>404</b>: se usó la llave compartida de la consola o un token de persona en lugar de la llave de tu empresa.
          </li>
          <li>
            <b>422</b> <code>VALIDATION_FAILED</code>: <code>details.fields</code> indica <code>end_user.external_id</code> o <code>end_user.attributes</code>.
          </li>
        </ul>

        <h3 className="mt-6 text-[15px] font-semibold">En la página: cargar el chat</h3>
        <CodeBlock code={widgetSnippet(origin, companyId)} label="Código del widget" />
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>
            <code>getToken</code>: devuelve <code>&quot;eu_…&quot;</code> o <code>{`{ token, expires_at }`}</code>. Se llama al abrir el chat y otra vez antes de que venza. El token se entrega al chat con <code>postMessage</code>, nunca en la URL.
          </li>
          <li>
            <code>container</code> (opcional): un elemento de tu página para mostrar el chat integrado en lugar del botón flotante.
          </li>
          <li>Solo los sitios que elegiste arriba pueden mostrar el chat y entregarle el token.</li>
        </ul>
      </details>

      <section className="glass panel" aria-labelledby="embed-can">
        <h2 id="embed-can" className="text-lg font-semibold">
          Qué podrán hacer tus clientes
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {CAN_DO.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>

      <section className="glass panel" aria-labelledby="embed-sec">
        <h2 id="embed-sec" className="text-lg font-semibold">
          Cuidados importantes
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">
          {CARE.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
