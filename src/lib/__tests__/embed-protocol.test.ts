import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { acceptParentMessage, isExpired, MSG, PROTOCOL_VERSION, parseIframeMessage, parseTokenMessage, refreshDelayMs } from "../embed-protocol.ts";

const TOKEN = "eu_abcdefghijklmnopqrstuvwxyz012345";
const EXP = "2026-01-01T12:15:00Z";
const msg = { type: "musk:token", token: TOKEN, expires_at: EXP };
const PARENT = { name: "parent" };
const ALLOWED = ["https://host.example", "http://localhost:8000"];

describe("parseTokenMessage", () => {
  it("accepts a well-formed token message", () => {
    assert.deepEqual(parseTokenMessage(msg), msg);
  });
  it("rejects wrong shapes", () => {
    for (const bad of [null, "x", [], {}, { ...msg, type: "musk:ready" }, { ...msg, token: "mk_live_abcdefghijkl" }, { ...msg, token: "eu_x" }, { ...msg, token: 1 }, { ...msg, expires_at: "soon" }, { ...msg, expires_at: undefined }]) {
      assert.equal(parseTokenMessage(bad), null, JSON.stringify(bad));
    }
  });
});

describe("acceptParentMessage (the origin check)", () => {
  const ev = (over: Partial<{ origin: string; source: unknown; data: unknown }> = {}) => ({ origin: "https://host.example", source: PARENT, data: msg, ...over });
  it("accepts the parent from an allowed origin", () => {
    assert.deepEqual(acceptParentMessage(ev(), PARENT, ALLOWED), msg);
    assert.deepEqual(acceptParentMessage(ev({ origin: "http://localhost:8000" }), PARENT, ALLOWED), msg);
  });
  it("refuses an origin that is not in the company's list, however close", () => {
    for (const origin of ["https://evil.example", "https://host.example.evil.test", "http://host.example", "https://host.example:8443", "https://HOST.example", "null", ""]) {
      assert.equal(acceptParentMessage(ev({ origin }), PARENT, ALLOWED), null, origin);
    }
  });
  it("refuses an allowed origin whose window is not the parent", () => {
    assert.equal(acceptParentMessage(ev({ source: { name: "sibling" } }), PARENT, ALLOWED), null);
    assert.equal(acceptParentMessage(ev({ source: null }), PARENT, ALLOWED), null);
  });
  it("refuses everything with no parent or an empty list", () => {
    assert.equal(acceptParentMessage(ev(), null, ALLOWED), null);
    assert.equal(acceptParentMessage(ev(), PARENT, []), null);
  });
  it("refuses a malformed payload even from the right place", () => {
    assert.equal(acceptParentMessage(ev({ data: { type: "musk:token", token: "nope" } }), PARENT, ALLOWED), null);
  });
});

describe("parseIframeMessage", () => {
  it("reads the four messages and clamps the height", () => {
    assert.deepEqual(parseIframeMessage({ type: "musk:ready", v: 1 }), { type: "musk:ready", v: 1 });
    assert.deepEqual(parseIframeMessage({ type: "musk:ready" }), { type: "musk:ready", v: 0 }); // an older iframe
    assert.deepEqual(parseIframeMessage({ type: "musk:token-expired" }), { type: "musk:token-expired" });
    assert.deepEqual(parseIframeMessage({ type: "musk:close" }), { type: "musk:close" });
    assert.deepEqual(parseIframeMessage({ type: "musk:resize", height: 480.4 }), { type: "musk:resize", height: 480 });
    assert.deepEqual(parseIframeMessage({ type: "musk:resize", height: 99999 }), { type: "musk:resize", height: 4000 });
    assert.equal(parseIframeMessage({ type: "musk:resize", height: "9" }), null);
    assert.equal(parseIframeMessage({ type: "other" }), null);
  });
});

describe("expiry timing", () => {
  const exp = "2026-01-01T12:15:00Z";
  const at = Date.parse(exp);
  it("asks about 60 s before the expiry", () => {
    assert.equal(refreshDelayMs(exp, at - 15 * 60_000), 14 * 60_000);
  });
  it("is zero when already inside the window or the date is invalid", () => {
    assert.equal(refreshDelayMs(exp, at - 10_000), 0);
    assert.equal(refreshDelayMs("nope", at), 0);
  });
  it("knows when a token is expired", () => {
    assert.equal(isExpired(exp, at - 1), false);
    assert.equal(isExpired(exp, at), true);
  });
});

describe("public/embed.js stays in step with the protocol", () => {
  const loader = readFileSync(new URL("../../../public/embed.js", import.meta.url), "utf8");
  it("uses exactly the same message type strings", () => {
    for (const type of Object.values(MSG)) assert.ok(loader.includes(`"${type}"`), type);
    const used = new Set([...loader.matchAll(/"(musk:[a-z-]+)"/g)].map((m) => m[1]));
    assert.deepEqual([...used].sort(), Object.values(MSG).sort());
  });
  it("never posts with a wildcard target origin", () => {
    assert.doesNotMatch(loader, /postMessage\([^)]*["']\*["']/);
  });
});

describe("protocol versions", () => {
  const PARENT = {};
  const ok = { origin: "https://host.example", source: PARENT };
  const allowed = ["https://host.example"];
  const token = "eu_abcdefghijklmnopqrstuvwxyz012345";
  const exp = "2026-01-01T12:15:00Z";
  it("an older loader (no `v`, only token and expires_at) still completes the handshake", () => {
    const m = acceptParentMessage({ ...ok, data: { type: "musk:token", token, expires_at: exp } }, PARENT, allowed);
    assert.equal(m?.type, "musk:token");
  });
  it("a newer loader (higher `v`, extra fields) is accepted too, unknown fields ignored", () => {
    const m = acceptParentMessage({ ...ok, data: { type: "musk:token", v: PROTOCOL_VERSION + 5, token, expires_at: exp, extra: { a: 1 } } }, PARENT, allowed);
    assert.equal(m?.type, "musk:token");
  });
  it("unknown message types from the loader are ignored, never an error", () => {
    assert.equal(acceptParentMessage({ ...ok, data: { type: "musk:something-new", v: 9 } }, PARENT, allowed), null);
    assert.equal(parseIframeMessage({ type: "musk:something-new" }), null);
  });
  it("a token-error from the loader passes the same origin gate", () => {
    assert.deepEqual(acceptParentMessage({ ...ok, data: { type: "musk:token-error", v: 1 } }, PARENT, allowed), { type: "musk:token-error" });
    assert.equal(acceptParentMessage({ ...ok, origin: "https://evil.example", data: { type: "musk:token-error" } }, PARENT, allowed), null);
  });
  it("the loader sends the version", () => {
    const loader = readFileSync(new URL("../../../public/embed.js", import.meta.url), "utf8");
    assert.match(loader, /PROTOCOL_VERSION = 1/);
    assert.ok(loader.includes(`var PROTOCOL_VERSION = ${PROTOCOL_VERSION};`));
  });
});
