import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { backendSnippet, copyText, KEY_PLACEHOLDER, mintEndpoint, WIDGET_AVAILABLE, WIDGET_SNIPPET } from "../embed-snippets.ts";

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
  it("is still marked as not available, and never puts the token in a URL", () => {
    assert.equal(WIDGET_AVAILABLE, false);
    assert.match(WIDGET_SNIPPET, /postMessage/);
    assert.doesNotMatch(WIDGET_SNIPPET, /[?&]token=/);
  });
});
