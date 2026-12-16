import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

// The header itself is built by frameAncestors (tested in embed-config.test.ts); this pins that
// src/proxy.ts really applies it to /embed and keeps the console routes behind the login.
describe("src/proxy.ts", () => {
  const src = readFileSync(new URL("../../proxy.ts", import.meta.url), "utf8");
  it("sets Content-Security-Policy from the company's origins on /embed", () => {
    assert.match(src, /isEmbedPath\(req\.nextUrl\.pathname\)/);
    assert.match(src, /headers\.set\("Content-Security-Policy", frameAncestors\(config\?\.allowedOrigins\)\)/);
    assert.match(src, /matcher: \[[^\]]*"\/embed"[^\]]*"\/embed\/:path\*"/);
  });
  it("keeps the session redirect for the console", () => {
    assert.match(src, /"\/empresa\/:path\*"/);
    assert.match(src, /new URL\("\/login"/);
  });
});
