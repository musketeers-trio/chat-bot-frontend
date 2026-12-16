import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APPEARANCE_DEFAULTS } from "../embed-appearance.ts";
import { frameAncestors, isCompanyId, isSafeOrigin, loadEmbedConfig, parseEmbedConfig } from "../embed-config.ts";

const body = (over: Record<string, unknown> = {}) => ({
  data: { company_id: "c1", theme: null, greeting: "Hola", allowed_origins: ["https://host.example", "http://localhost:8000"], ...over },
  meta: {},
});

describe("frameAncestors", () => {
  it("lists the company's origins", () => {
    assert.equal(frameAncestors(["https://host.example", "http://localhost:8000"]), "frame-ancestors https://host.example http://localhost:8000");
  });
  it("is 'none' with no origins, no config or an unknown company", () => {
    assert.equal(frameAncestors([]), "frame-ancestors 'none'");
    assert.equal(frameAncestors(null), "frame-ancestors 'none'");
    assert.equal(frameAncestors(undefined), "frame-ancestors 'none'");
  });
  it("can never be talked into adding a directive or a wildcard", () => {
    for (const evil of ["*", "https://*.example", "https://a.example; script-src *", "https://a.example https://b.example", "'self'", "https://a.example\r\nX: y", "data:", "https://a.example/path"]) {
      assert.equal(isSafeOrigin(evil), false, evil);
      assert.equal(frameAncestors([evil]), "frame-ancestors 'none'", evil);
    }
  });
});

describe("parseEmbedConfig", () => {
  it("reads the backend's public shape", () => {
    assert.deepEqual(parseEmbedConfig(body()), { companyId: "c1", allowedOrigins: ["https://host.example", "http://localhost:8000"], greeting: "Hola", theme: null, appearance: APPEARANCE_DEFAULTS });
  });
  it("drops unsafe or duplicate origins and rejects garbage", () => {
    assert.deepEqual(parseEmbedConfig(body({ allowed_origins: ["https://a.example", "https://a.example", "*"] }))?.allowedOrigins, ["https://a.example"]);
    assert.equal(parseEmbedConfig(null), null);
    assert.equal(parseEmbedConfig({ data: { company_id: "c1" } }), null);
    assert.equal(parseEmbedConfig(body({ company_id: "../x" })), null);
  });
});

describe("loadEmbedConfig", () => {
  const src = (res: () => Response | Promise<Response>, seen: { url?: string; auth?: string } = {}) => ({
    base: "http://backend.test/",
    key: "shared-key",
    fetch: (async (url: string, init: RequestInit) => {
      seen.url = url;
      seen.auth = (init.headers as Record<string, string>).Authorization;
      return res();
    }) as unknown as typeof fetch,
  });
  it("calls the backend with the shared key and returns the config", async () => {
    const seen: { url?: string; auth?: string } = {};
    const cfg = await loadEmbedConfig("c1", src(() => Response.json(body()), seen));
    assert.equal(seen.url, "http://backend.test/api/v1/embed/companies/c1");
    assert.equal(seen.auth, "Bearer shared-key");
    assert.equal(cfg?.companyId, "c1");
  });
  it("is null for an unknown company, a backend error, a network failure or a mismatched id", async () => {
    assert.equal(await loadEmbedConfig("c1", src(() => Response.json({ error: {} }, { status: 404 }))), null);
    assert.equal(await loadEmbedConfig("c1", src(() => new Response("x", { status: 500 }))), null);
    assert.equal(await loadEmbedConfig("c1", src(() => Promise.reject(new Error("down")))), null);
    assert.equal(await loadEmbedConfig("c2", src(() => Response.json(body()))), null);
  });
  it("never calls the backend for a malformed company id or without a key", async () => {
    let calls = 0;
    const s = { ...src(() => Response.json(body())), fetch: (async () => (calls++, Response.json(body()))) as unknown as typeof fetch };
    assert.equal(await loadEmbedConfig("../etc", s), null);
    assert.equal(await loadEmbedConfig(undefined, s), null);
    assert.equal(await loadEmbedConfig("c1", { ...s, key: "" }), null);
    assert.equal(calls, 0);
    assert.equal(isCompanyId("a b"), false);
  });
});
