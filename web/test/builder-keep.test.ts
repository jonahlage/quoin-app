import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { keepStep, replaceAsk, slotFilled } from "../src/builder-keep.ts";

const builder = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");

/**
 * An empty slot writes at once. A filled slot asks, and a second click on that same ask writes.
 */
test("an empty slot is kept at once and a full slot asks first", () => {
  assert.equal(slotFilled("{\"pieces\":[]}\n"), true);
  assert.equal(slotFilled(""), false);
  assert.equal(slotFilled(null), false);
  assert.equal(replaceAsk(0), "Slot 1 already holds a yard. Click Keep 1 again to replace it.");
  assert.equal(keepStep(false, "", 0), "write");
  assert.equal(keepStep(true, "Kept slot 1.", 0), "ask");
  // The second click only writes when the note is still that slot's ask.
  assert.equal(keepStep(true, replaceAsk(0), 0), "write");
  assert.equal(keepStep(true, replaceAsk(0), 1), "ask");
});

/**
 * The builder page asks through keepStep and shows the replace line, so a full slot is not overwritten on the first click.
 */
test("the builder asks again unless that ask is still the note", () => {
  assert.match(builder, /keepStep\(slotFilled/);
  assert.match(builder, /say\(replaceAsk\(/);
});
