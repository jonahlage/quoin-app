import assert from "node:assert/strict";
import { test } from "node:test";
import { carryPoint } from "../src/carry-shot.ts";

const from = { x: -2, y: 1.2, z: 0.4 };
const to = { x: 0.02, y: 0.77, z: 0.2 };

test("a carried scroll starts in the hand-off place and ends on the destination", () => {
  assert.deepEqual(carryPoint(0, from, to), from);
  assert.deepEqual(carryPoint(1, from, to), to);
  assert.deepEqual(carryPoint(-1, from, to), from);
  assert.deepEqual(carryPoint(2, from, to), to);
});

test("a carried scroll lifts above both ends in the middle of the arc", () => {
  const mid = carryPoint(0.5, from, to);
  assert.ok(mid.y > from.y);
  assert.ok(mid.y > to.y);
  assert.ok(mid.x > from.x && mid.x < to.x);
});
