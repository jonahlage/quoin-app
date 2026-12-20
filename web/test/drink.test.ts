import assert from "node:assert/strict";
import { test } from "node:test";
import { DRINK_AFTER_MS, DRINK_LIFT_MS, drinkPose } from "../src/drink.ts";

/**
 * The mug lifts, gulps, and is back on the table before the room starts to swim.
 */
test("the mug is back down before the room starts to swim", () => {
  const start = drinkPose(0);
  assert.equal(start.lift, 0);
  assert.equal(start.drunk, false);
  const mouth = drinkPose(DRINK_LIFT_MS * 0.5);
  assert.ok(mouth.lift > 0.9);
  assert.equal(mouth.gulp, true);
  assert.equal(mouth.drunk, false);
  const down = drinkPose(DRINK_LIFT_MS);
  // The mug is down at the end of the lift, and the swim has not started yet.
  assert.equal(down.down, true);
  assert.equal(down.lift, 0);
  assert.equal(down.drunk, false);
  const early = drinkPose(DRINK_LIFT_MS + DRINK_AFTER_MS - 50);
  assert.equal(early.drunk, false);
  const swimming = drinkPose(DRINK_LIFT_MS + DRINK_AFTER_MS);
  assert.equal(swimming.drunk, true);
});
