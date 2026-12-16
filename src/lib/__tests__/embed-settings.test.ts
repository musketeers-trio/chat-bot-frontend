import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addOrigin, MAX_GREETING, MAX_ORIGINS, normalizeOrigin, parseEmbedSettings, saveEmbedSettings, toPayload, type EmbedSettings } from "../embed-settings.ts";

const SETTINGS: EmbedSettings = { theme: "dark", greeting: "Hola", allowedOrigins: ["https://app.acme.co"], updatedAt: "2026-12-15T12:00:00.000Z" };

describe("normalizeOrigin (same rules the backend applies)", () => {
  it("lowercases, drops a trailing slash and a default port", () => {
    assert.equal(normalizeOrigin("https://App.Acme.co/"), "https://app.acme.co");
    assert.equal(normalizeOrigin("https://acme.co:443"), "https://acme.co");
    assert.equal(normalizeOrigin("https://acme.co:8443"), "https://acme.co:8443");
  });
  it("refuses what is not a single site origin", () => {
    for (const bad of ["", " ", "acme.co", "https://*.acme.co", "https://acme.co/tienda", "https://acme.co?x=1", "https://u:p@acme.co", "http://acme.co", "ftp://acme.co", "javascript:alert(1)", "https://10.0.0.1", "https://intranet", "https://acme.co:0", "https://acme.co:99999", "https://ac me.co"]) {
      assert.equal(normalizeOrigin(bad), "", JSON.stringify(bad));
    }
  });
  it("accepts http only for localhost and 127.0.0.1 (the backend still decides)", () => {
    assert.equal(normalizeOrigin("http://localhost:3002"), "http://localhost:3002");
    assert.equal(normalizeOrigin("http://127.0.0.1:8000"), "http://127.0.0.1:8000");
  });
});

describe("addOrigin", () => {
  it("adds a clean origin once and keeps the order", () => {
    const r = addOrigin(["https://a.co"], "https://B.co/");
    assert.deepEqual(r, { ok: true, origins: ["https://a.co", "https://b.co"] });
  });
  it("says why it did not add", () => {
    assert.deepEqual(addOrigin(["https://a.co"], "https://a.co"), { ok: false, message: "Ese sitio ya está en la lista." });
    assert.equal(addOrigin([], "acme").ok, false);
    const full = Array.from({ length: MAX_ORIGINS }, (_, i) => `https://h${i}.co`);
    assert.deepEqual(addOrigin(full, "https://z.co"), { ok: false, message: `Máximo ${MAX_ORIGINS} sitios.` });
  });
});

describe("parseEmbedSettings", () => {
  it("reads the backend's shape", () => {
    assert.deepEqual(parseEmbedSettings({ theme: "dark", greeting: "Hola", allowed_origins: ["https://app.acme.co"], updated_at: "2026-12-15T12:00:00.000Z" }), SETTINGS);
  });
  it("falls back to nothing allowed for a missing or odd body", () => {
    for (const raw of [null, undefined, {}, "x", [], { allowed_origins: "no" }]) {
      assert.deepEqual(parseEmbedSettings(raw), { theme: "auto", greeting: "", allowedOrigins: [], updatedAt: null });
    }
    assert.equal(parseEmbedSettings({ theme: "neon" }).theme, "auto");
    assert.deepEqual(parseEmbedSettings({ allowed_origins: ["https://ok.co", 5, "https://*.bad.co"] }).allowedOrigins, ["https://ok.co"]);
  });
});

describe("toPayload", () => {
  it("is exactly what PUT /company/embed takes, and trims the greeting", () => {
    assert.deepEqual(toPayload({ ...SETTINGS, greeting: "  Hola  " }), { theme: "dark", greeting: "Hola", allowed_origins: ["https://app.acme.co"] });
    assert.ok(MAX_GREETING === 280);
  });
});

describe("saveEmbedSettings", () => {
  const ok = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 });
  it("sends PUT with the payload and returns what the backend stored", async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    const f = async (url: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(url), init };
      return new Response(JSON.stringify({ data: { theme: "dark", greeting: "Hola", allowed_origins: ["https://app.acme.co"], updated_at: "2026-12-15T12:00:00.000Z" } }), { status: 200 });
    };
    const r = await saveEmbedSettings(SETTINGS, f as typeof fetch);
    assert.deepEqual(r, { ok: true, data: SETTINGS });
    assert.equal(seen?.url, "/api/backend/company/embed");
    assert.equal(seen?.init?.method, "PUT");
    assert.deepEqual(JSON.parse(String(seen?.init?.body)), toPayload(SETTINGS));
  });
  it("turns a 422 on allowed_origins into a message for that field", async () => {
    const f = async () => new Response(JSON.stringify({ error: { code: "VALIDATION_FAILED", message: "x", details: { fields: ["allowed_origins"] } } }), { status: 422 });
    const r = await saveEmbedSettings(SETTINGS, f as typeof fetch);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.message, /sitios/i);
  });
  it("never throws: a network failure is a message", async () => {
    const r = await saveEmbedSettings(SETTINGS, (async () => Promise.reject(new Error("down"))) as typeof fetch);
    assert.deepEqual(r, { ok: false, message: "No pude conectar con el servidor." });
    void ok;
  });
});
