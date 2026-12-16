import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { backendSnippet, copyText, handoffMessage, KEY_PLACEHOLDER, mintEndpoint, WIDGET_AVAILABLE, WIDGET_SNIPPET, widgetSnippet } from "../embed-snippets.ts";

const BASE = "https://api.example.test/api/v1";

describe("backend snippets", () => {
  it("point at the end-user-tokens endpoint of the given API base", () => {
    assert.equal(mintEndpoint(`${BASE}/`), `${BASE}/end-user-tokens`);
    assert.match(backendSnippet("curl", BASE), /curl -X POST https:\/\/api\.example\.test\/api\/v1\/end-user-tokens/);
    assert.match(backendSnippet("node", BASE), /fetch\("https:\/\/api\.example\.test\/api\/v1\/end-user-tokens"/);
  });
  it("carry the contract headers and body, and only the placeholder key", () => {
    for (const kind of ["curl", "node"] as const) {
      const s = backendSnippet(kind, BASE);
      assert.ok(s.includes(KEY_PLACEHOLDER), kind);
      assert.ok(s.includes("Content-Type"), kind);
      assert.ok(s.includes('"external_id": "user-123"'), kind);
      assert.ok(s.includes('"plan": "pro"'), kind);
      assert.doesNotMatch(s, /mk_live_(?!XXXXXXXX)/, kind);
    }
  });
});

describe("copyText", () => {
  it("writes the exact text and reports success", async () => {
    const seen: string[] = [];
    const text = backendSnippet("curl", BASE);
    assert.equal(await copyText(text, { writeText: async (t) => void seen.push(t) }), true);
    assert.deepEqual(seen, [text]);
  });
  it("reports failure instead of throwing", async () => {
    assert.equal(await copyText("x", { writeText: async () => Promise.reject(new Error("denied")) }), false);
    assert.equal(await copyText("x", undefined), false);
  });
});

describe("widget snippet", () => {
  it("is available now", () => {
    assert.equal(WIDGET_AVAILABLE, true);
  });
  it("loads embed.js from the chat origin and calls MuskChat.init with a getToken", () => {
    const s = widgetSnippet("https://chat.example.test/", "co-123");
    assert.ok(s.startsWith('<script src="https://chat.example.test/embed.js" defer></script>'));
    assert.ok(s.includes('company: "co-123"'));
    assert.match(s, /MuskChat\.init\(\{/);
    assert.match(s, /getToken: async \(\) => \{/);
  });
  it("uses only placeholders by default, never a real key, host or token in a URL", () => {
    assert.equal(WIDGET_SNIPPET, widgetSnippet());
    assert.ok(WIDGET_SNIPPET.includes("https://<DOMINIO-DEL-CHAT>/embed.js"));
    assert.ok(WIDGET_SNIPPET.includes('company: "<TU_COMPANY_ID>"'));
    assert.doesNotMatch(WIDGET_SNIPPET, /mk_live_[A-Za-z0-9]/);
    assert.doesNotMatch(WIDGET_SNIPPET, /[?&]token=/);
    assert.doesNotMatch(WIDGET_SNIPPET, /postMessage\(.*"\*"/);
  });
});

describe("handoffMessage (what a non-technical admin sends to their developer)", () => {
  const msg = handoffMessage({ apiBase: BASE, chatOrigin: "https://chat.example.test", companyId: "co-123" });
  it("is plain Spanish, names the two jobs, and carries the exact snippets and values", () => {
    assert.match(msg, /^Hola/);
    assert.ok(msg.includes(backendSnippet("curl", BASE)));
    assert.ok(msg.includes(widgetSnippet("https://chat.example.test", "co-123")));
    assert.ok(msg.includes("co-123"));
    assert.ok(msg.includes("https://chat.example.test"));
    assert.match(msg, /15 minutos/);
  });
  it("tells the developer the key never goes to the browser, and never contains a real key or a token in a URL", () => {
    assert.match(msg, /nunca en el navegador/i);
    assert.ok(msg.includes(KEY_PLACEHOLDER));
    assert.doesNotMatch(msg, /mk_live_(?!XXXXXXXX)[A-Za-z0-9]/);
    assert.doesNotMatch(msg, /[?&]token=/);
  });
});
