import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSkillIds, toggleSkill, usableSkillIds } from "../dot-skills.ts";

test("toggling adds a skill once and removes it on the second tap", () => {
  assert.deepEqual(toggleSkill([], "s1"), ["s1"]);
  assert.deepEqual(toggleSkill(["s1"], "s2"), ["s1", "s2"]);
  assert.deepEqual(toggleSkill(["s1", "s2"], "s1"), ["s2"]);
});

test("only enabled skills from the company catalog can be used", () => {
  const catalog = [{ id: "s1", enabled: true }, { id: "s2", enabled: false }];
  assert.deepEqual(usableSkillIds(["s1", "s2", "ghost"], catalog), ["s1"]);
});

test("stored skill ids are cleaned: strings only, no duplicates, capped", () => {
  assert.deepEqual(cleanSkillIds(["a", "a", 3, null, "b"]), ["a", "b"]);
  assert.deepEqual(cleanSkillIds("a"), []);
  assert.equal(cleanSkillIds(Array.from({ length: 40 }, (_, i) => `s${i}`)).length, 30);
});
