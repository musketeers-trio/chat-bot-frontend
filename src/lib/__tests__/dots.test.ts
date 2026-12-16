import { test } from "node:test";
import assert from "node:assert/strict";
import { startsOpen } from "../dot-launch.ts";

test("a Dot starts closed unless the company asked it to start open", () => {
  assert.equal(startsOpen(undefined), false);
  assert.equal(startsOpen(null), false);
  assert.equal(startsOpen(false), false);
  assert.equal(startsOpen("true"), false);
  assert.equal(startsOpen(true), true);
});
