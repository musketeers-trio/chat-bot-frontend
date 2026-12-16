import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { APPEARANCE_DEFAULTS, HEADER_IDS, isHexColor, parseAppearance, SEASON_IDS, TONE_IDS } from "../embed-appearance.ts";
import { greetingOf, defaultGreeting } from "../embed-look.ts";
import { nextConnection } from "../embed-connection.ts";
import { COSTUMES } from "../costumes.ts";

describe("parseAppearance", () => {
  it("keeps a valid saved look (the backend's real example)", () => {
    const a = parseAppearance({ name: "Maker", accent: "#1951FC", header: "gradient", costume: "mago", season: "off", tone: "calmado", subtitle: "Hola", starters: ["¿Qué puedes hacer?", "Otra"] });
    assert.deepEqual(a, { name: "Maker", accent: "#1951fc", header: "gradient", costume: "mago", season: "off", tone: "calmado", subtitle: "Hola", starters: ["¿Qué puedes hacer?", "Otra"] });
  });
  it("falls back to the defaults for {}, null and junk", () => {
    for (const raw of [{}, null, undefined, "x", [], 5]) assert.deepEqual(parseAppearance(raw), APPEARANCE_DEFAULTS);
  });
  it("replaces every unknown value one by one", () => {
    const a = parseAppearance({ accent: "red", header: "rainbow", costume: "pirata", season: "verano", tone: "enojado", name: "  ", starters: "no" });
    assert.deepEqual(a, APPEARANCE_DEFAULTS);
  });
  it("never lets a non-hex accent through (CSS injection)", () => {
    for (const bad of ["#fff", "#1951fc; background:url(x)", "url(x)", "#12345g", "#1951fcaa", "javascript:1", 0xffffff]) {
      assert.equal(isHexColor(bad), false, String(bad));
      assert.equal(parseAppearance({ accent: bad }).accent, APPEARANCE_DEFAULTS.accent);
    }
  });
  it("cleans and caps the texts and starters", () => {
    const a = parseAppearance({ name: "N".repeat(80), subtitle: "a\u0000b\n c", starters: ["", "x".repeat(200), 5, "1", "2", "3", "4", "5", "6"] });
    assert.equal(a.name.length, 40);
    assert.equal(a.subtitle, "a b c");
    assert.equal(a.starters.length, 6);
    assert.equal(a.starters[0].length, 80);
  });
  it("ignores the console's default subtitle (it talks about a voice button)", () => {
    assert.equal(parseAppearance({ subtitle: "Escríbeme o háblame con el botón de voz. Guardo cada conversación." }).subtitle, "");
  });
});

describe("the lists stay in step with the app's own", () => {
  const settings = readFileSync(new URL("../settings.ts", import.meta.url), "utf8");
  const season = readFileSync(new URL("../season.ts", import.meta.url), "utf8");
  it("defaults match settings.ts DEFAULTS", () => {
    assert.ok(settings.includes(`accent: "${APPEARANCE_DEFAULTS.accent}"`));
    assert.ok(settings.includes(`costume: "${APPEARANCE_DEFAULTS.costume}"`));
    assert.ok(settings.includes(`header: "${APPEARANCE_DEFAULTS.header}"`));
    assert.ok(settings.includes(`season: "${APPEARANCE_DEFAULTS.season}"`));
    assert.ok(settings.includes(`tone: "${APPEARANCE_DEFAULTS.tone}"`));
  });
  it("ids match the app's types", () => {
    for (const h of HEADER_IDS) assert.ok(settings.includes(`"${h}"`), h);
    for (const t of TONE_IDS) assert.ok(settings.includes(`"${t}"`), t);
    for (const s of SEASON_IDS) assert.ok(season.includes(`"${s}"`), s);
    assert.equal(COSTUMES.length, 9);
  });
});

describe("greeting", () => {
  it("is the company's greeting, then the profile subtitle, then ours", () => {
    assert.equal(greetingOf("Bienvenido", "Subtítulo"), "Bienvenido");
    assert.equal(greetingOf("  ", "Subtítulo"), "Subtítulo");
    assert.equal(greetingOf(null, ""), defaultGreeting);
  });
});

describe("connection state (never 'Conectando…' forever)", () => {
  it("a token connects, a failure or timeout without one shows the error, retry starts over", () => {
    assert.equal(nextConnection("connecting", "token", true), "connected");
    assert.equal(nextConnection("connecting", "token-error", false), "error");
    assert.equal(nextConnection("connecting", "timeout", false), "error");
    assert.equal(nextConnection("error", "retry", false), "connecting");
    assert.equal(nextConnection("error", "token", true), "connected");
  });
  it("a late failure with a token in hand does not replace the chat", () => {
    assert.equal(nextConnection("connected", "token-error", true), "connected");
    assert.equal(nextConnection("connected", "timeout", true), "connected");
  });
});

describe("dev and cache config", () => {
  const cfg = readFileSync(new URL("../../../next.config.ts", import.meta.url), "utf8");
  it("hides the dev badge and gives embed.js a short cache lifetime", () => {
    assert.match(cfg, /devIndicators: false/);
    assert.match(cfg, /source: "\/embed\.js"[^}]*max-age=300, must-revalidate/);
  });
});
