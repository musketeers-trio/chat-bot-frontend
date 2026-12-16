/**
 * Snippets shown in the "Integración" section. Pure functions: no React, no `window`, so the exact
 * text the copy buttons put on the clipboard is unit-tested (src/lib/__tests__/embed-snippets.test.ts).
 *
 * Backend contract: POST {API_BASE}/end-user-tokens (chat-bot repo, ADR 0010/0011).
 */

/** Never a real key. The real one is shown once, when it is created in the Keys section. */
export const KEY_PLACEHOLDER = "mk_live_XXXXXXXX";

export type BackendSnippetKind = "curl" | "node";

/** `base` is the API base the front already uses (`apiBaseUrl()`, includes `/api/v1`). */
export const mintEndpoint = (base: string) => `${base.replace(/\/$/, "")}/end-user-tokens`;

const BODY = `{
  "end_user": {
    "external_id": "user-123",
    "attributes": { "plan": "pro" }
  }
}`;

export function backendSnippet(kind: BackendSnippetKind, base: string): string {
  const url = mintEndpoint(base);
  if (kind === "curl") {
    return `curl -X POST ${url} \\
  -H "Authorization: Bearer ${KEY_PLACEHOLDER}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "end_user": {
      "external_id": "user-123",
      "attributes": { "plan": "pro" }
    }
  }'`;
  }
  return `// Server side only. The key must never reach the browser.
const res = await fetch("${url}", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.MUSK_API_KEY}\`, // ${KEY_PLACEHOLDER}
    "Content-Type": "application/json",
  },
  body: JSON.stringify(${BODY.replace(/\n/g, "\n  ")}),
});
if (!res.ok) throw new Error(\`Maker \${res.status}\`); // do not log the response body
const { data } = await res.json();
// data.token lives 15 minutes: send it only to this person's browser.`;
}

export const RESPONSE_EXAMPLE = `{
  "data": {
    "token": "eu_...",
    "kind": "identified",
    "external_id": "user-123",
    "expires_at": "2026-01-01T12:15:00Z"
  },
  "meta": { "request_id": "..." }
}`;

/** The loader (public/embed.js) and the /embed page ship with this app. */
export const WIDGET_AVAILABLE = true;

/** Never a real company id or host: the console fills in its own id and this app's origin. */
export const COMPANY_ID_PLACEHOLDER = "<TU_COMPANY_ID>";
export const CHAT_ORIGIN_PLACEHOLDER = "https://<DOMINIO-DEL-CHAT>";

/** `origin` is where this app is served (it serves /embed.js and /embed); `companyId` is not a secret. */
export function widgetSnippet(origin: string = CHAT_ORIGIN_PLACEHOLDER, companyId: string = COMPANY_ID_PLACEHOLDER): string {
  return `<script src="${origin.replace(/\/$/, "")}/embed.js" defer></script>
<script>
  document.addEventListener("DOMContentLoaded", () => {
    MuskChat.init({
      company: "${companyId}",
      // Ask YOUR backend (step 1) for this person's token. It must return
      // "eu_..." or { token, expires_at }. Never put your mk_live_ key here.
      getToken: async () => {
        const res = await fetch("/your-backend/musk-token", { credentials: "same-origin" });
        if (!res.ok) throw new Error("token request failed");
        return res.json();
      },
      // container: document.getElementById("chat"), // optional: inline instead of the floating button
    });
  });
</script>`;
}

/** Snippet with placeholders only: what the tests pin and what shows before the page knows its origin. */
export const WIDGET_SNIPPET = widgetSnippet();

/**
 * One message an admin who does not program can send as it is to whoever builds their website:
 * what to do on the server, what to paste in the page, and the values to use. Plain text, ready to copy.
 */
export function handoffMessage({ apiBase, chatOrigin, companyId }: { apiBase: string; chatOrigin: string; companyId: string }): string {
  return `Hola, necesito poner el chat de Maker en nuestro sitio web. Son dos cosas pequeñas:

1) En nuestro SERVIDOR (nunca en el navegador), cuando una persona entre a nuestro sitio, hay que pedirle a Maker un "token" para ella. Dura 15 minutos y se vuelve a pedir cuando venza. La llave (${KEY_PLACEHOLDER}) la entrega quien administra la cuenta de Maker y debe vivir solo en el servidor, nunca en el navegador ni en el código de la página:

${backendSnippet("curl", apiBase)}

2) En la página donde queremos el chat, pegar este código. Hay que crear en nuestro servidor la dirección /your-backend/musk-token que devuelva el token del paso 1 a la persona que está en la página:

${widgetSnippet(chatOrigin, companyId)}

Datos que se usan:
- Dirección de Maker para pedir el token: ${mintEndpoint(apiBase)}
- Dirección del chat: ${chatOrigin}
- ID de nuestra empresa: ${companyId}

El chat solo aparece en los sitios que nuestra empresa autorizó en el panel de Maker (sección «Tu sitio web»). Si algo falla, avísame con el mensaje de error que veas.`;
}

export type Clipboard = { writeText(text: string): Promise<void> };

/** Copies `text` and reports whether it worked, never throwing (no permission, insecure context, no API). */
export async function copyText(text: string, clipboard: Clipboard | undefined): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
