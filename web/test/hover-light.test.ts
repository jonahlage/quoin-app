import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { hoverLightAt } from "../src/hover-light.ts";

/**
 * A lit hover light eases toward the next roll instead of jumping, and lands on that roll at the end.
 */
test("a lit hover light eases toward the next roll", () => {
  const here = { x: 0, y: 1, z: 0 };
  const next = { x: 1, y: 1, z: 0 };
  const early = hoverLightAt(here, next, 0.2);
  assert.ok(early.x > here.x);
  // At 0.2 a straight clock would already be halfway; ease keeps it short of 0.5.
  assert.ok(early.x < 0.5, "the start is slower than a jump");
  assert.equal(early.y, 1);
  assert.equal(early.z, 0);
  const landed = hoverLightAt(here, next, 1);
  assert.equal(landed.x, 1);
  assert.equal(landed.y, 1);
  assert.equal(landed.z, 0);
});

/**
 * The hall eases the hover light across rolls and does not copy the hover point onto the light.
 */
test("the hover light eases across instead of jumping onto the roll", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const glow = hall.slice(hall.indexOf("function updateHoverGlow"), hall.indexOf("let job"));
  assert.match(glow, /hoverLightAt/);
  // A nearly dark light may jump; a lit one must ease.
  assert.match(glow, /intensity < 0\.05/);
  assert.doesNotMatch(glow, /position\.copy\(hoverAt\)/);
});
