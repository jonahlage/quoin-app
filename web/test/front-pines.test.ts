import assert from "node:assert/strict";
import { test } from "node:test";
import { pineShape } from "../src/hall-frame.ts";

/**
 * A front pine is tall and narrow: a thin crown, a long trunk, and a trunk thicker than a sapling.
 */
test("front pines are tall and narrow, with a thick trunk", () => {
  const shape = pineShape(12);
  assert.ok(shape.crownRadius < 12 * 0.2);
  assert.ok(shape.trunkHeight > 12 * 0.4);
  assert.ok(shape.trunkRadius > 0.3);
});
