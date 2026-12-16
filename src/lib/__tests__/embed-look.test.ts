import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultGreeting, gazeToward, greetingOf, isEmbedPath, orbStateFor, parseThemePref, resolveTheme, statusLine } from "../embed-look.ts";
import { acceptLauncherMessage, parseLauncherMessage } from "../embed-protocol.ts";

describe("theme", () => {
  it("honors light, dark and auto; unknown is auto", () => {
    assert.equal(parseThemePref("dark"), "dark");
    assert.equal(parseThemePref("light"), "light");
    for (const v of ["auto", "", null, undefined, 3, "blue"]) assert.equal(parseThemePref(v), "auto");
    assert.equal(resolveTheme("light", true), "light");
    assert.equal(resolveTheme("dark", false), "dark");
    assert.equal(resolveTheme("auto", true), "dark");
    assert.equal(resolveTheme("auto", false), "light");
  });
});

describe("isEmbedPath", () => {
  it("covers /embed and everything under it, nothing else", () => {
    for (const p of ["/embed", "/embed/launcher", "/embed/x/y"]) assert.equal(isEmbedPath(p), true, p);
    for (const p of ["/", "/embedded", "/empresa", "/embed-demo.html", "/api/embed"]) assert.equal(isEmbedPath(p), false, p);
  });
});

describe("Orb state and status", () => {
  it("thinks, then speaks while the answer streams, and is idle otherwise", () => {
    assert.equal(orbStateFor(null), "idle");
    assert.equal(orbStateFor({ active: true, text: "" }), "thinking");
    assert.equal(orbStateFor({ active: true, text: "Ho" }), "speaking");
    assert.equal(orbStateFor({ active: true, text: "", waitingForCompany: true }), "thinking");
    assert.equal(orbStateFor({ active: false, text: "x" }), "idle");
  });
  it("says what Maker is doing", () => {
    assert.equal(statusLine(null, false), "Conectando…");
    assert.equal(statusLine(null, true), "En línea");
    assert.equal(statusLine({ active: true, text: "" }, true), "Pensando…");
    assert.equal(statusLine({ active: true, text: "a" }, true), "Escribiendo…");
    assert.equal(statusLine({ active: true, text: "", waitingForCompany: true }, true), "Esperando aprobación de la empresa");
  });
});

describe("greeting", () => {
  it("uses the company's, or ours when empty", () => {
    assert.equal(greetingOf("  Bienvenido a SOS "), "Bienvenido a SOS");
    for (const g of [null, undefined, "", "   "]) assert.equal(greetingOf(g), defaultGreeting);
  });
});

describe("gazeToward", () => {
  const rect = { left: 900, top: 500, width: 100, height: 100 };
  it("is 0 at the center, and signed toward the pointer", () => {
    assert.deepEqual(gazeToward({ x: 950, y: 550 }, rect), { x: 0, y: 0 });
    const g = gazeToward({ x: 750, y: 550 }, rect);
    assert.ok(g.x < 0 && g.y === 0);
  });
  it("saturates at the edges", () => {
    assert.deepEqual(gazeToward({ x: -9999, y: 9999 }, rect), { x: -1, y: 1 });
  });
});

describe("launcher messages", () => {
  const PARENT = {};
  const ok = { origin: "https://host.example", source: PARENT };
  it("parses state and pointer, clamping the pointer", () => {
    assert.deepEqual(parseLauncherMessage({ type: "musk:state", open: true }), { type: "musk:state", open: true });
    assert.deepEqual(parseLauncherMessage({ type: "musk:pointer", x: 5, y: -5 }), { type: "musk:pointer", x: 1, y: -1 });
    for (const bad of [null, {}, { type: "musk:state", open: "yes" }, { type: "musk:pointer", x: "1", y: 0 }, { type: "musk:pointer", x: NaN, y: 0 }, { type: "musk:token" }]) assert.equal(parseLauncherMessage(bad), null);
  });
  it("applies the same origin + parent gate as the chat", () => {
    const data = { type: "musk:state", open: false };
    assert.ok(acceptLauncherMessage({ ...ok, data }, PARENT, ["https://host.example"]));
    assert.equal(acceptLauncherMessage({ ...ok, origin: "https://evil.example", data }, PARENT, ["https://host.example"]), null);
    assert.equal(acceptLauncherMessage({ ...ok, source: {}, data }, PARENT, ["https://host.example"]), null);
    assert.equal(acceptLauncherMessage({ ...ok, data }, PARENT, []), null);
  });
});
