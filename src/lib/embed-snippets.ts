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
if (!res.ok) throw new Error(\`Musk \${res.status}\`); // do not log the response body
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

/**
 * The widget loader and the /embed page are a later phase and do NOT exist yet. This single constant is
 * the text to update when they ship; the UI shows it as "Próximamente" with the copy button disabled
 * until `WIDGET_AVAILABLE` is true.
 */
export const WIDGET_AVAILABLE = false;
export const WIDGET_SNIPPET = `<script src="https://widget.example.com/loader.js" async></script>
<script>
  // Hand the token from step 1 to the widget with postMessage, never in the URL.
  window.addEventListener("musk:ready", (e) => {
    e.detail.postMessage({ type: "musk:token", token: TOKEN_FROM_YOUR_BACKEND });
  });
</script>`;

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
