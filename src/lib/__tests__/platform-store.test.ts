import { test } from "node:test";
import assert from "node:assert/strict";
import { reconcile } from "../platform-store.ts";

type Co = { id: string; name: string };
type P = { companies: Co[]; keys: unknown[]; log: unknown[] };
const seed = (): P => ({ companies: [{ id: "c_acme", name: "Acme" }, { id: "c_nubex", name: "Nubex" }], keys: [], log: [] });

test("no stored data starts from the seed and needs no backup", () => {
  const r = reconcile(null, seed);
  assert.deepEqual(r.platform, seed());
  assert.equal(r.backup, undefined);
});

test("unreadable stored data is kept as a backup, never silently dropped", () => {
  const raw = "{not json";
  const r = reconcile(raw, seed);
  assert.deepEqual(r.platform, seed());
  assert.equal(r.backup, raw);
});

test("missing lists are filled in and the person's own companies and keys survive", () => {
  const raw = JSON.stringify({ companies: [{ id: "c_mia", name: "Mía" }], keys: [{ id: "k1" }] });
  const r = reconcile(raw, seed);
  assert.equal(r.backup, undefined);
  assert.deepEqual(r.platform.keys, [{ id: "k1" }]);
  assert.deepEqual(r.platform.log, []);
  assert.ok(r.platform.companies.some((c) => c.id === "c_mia"));
});

test("demo companies missing from the stored data are added back, without duplicates", () => {
  const raw = JSON.stringify({ companies: [{ id: "c_acme", name: "Acme" }], keys: [], log: [] });
  const r = reconcile(raw, seed);
  const ids = r.platform.companies.map((c) => c.id);
  assert.deepEqual(ids.sort(), ["c_acme", "c_nubex"]);
});
