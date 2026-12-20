import assert from "node:assert/strict";
import { test } from "node:test";
import { carryPoint } from "../src/carry-shot.ts";

const from = { x: -2, y: 1.2, z: 0.4 };
const to = { x: 0.02, y: 0.77, z: 0.2 };

/**
 * A carry starts at the hand-off, ends on the destination, and clamps progress outside 0..1.
 */
test("a carried scroll starts in the hand-off place and ends on the destination", () => {
  assert.deepEqual(carryPoint(0, from, to), from);
  assert.deepEqual(carryPoint(1, from, to), to);
  // Progress past the ends must not overshoot either place.
  assert.deepEqual(carryPoint(-1, from, to), from);
  assert.deepEqual(carryPoint(2, from, to), to);
});

/**
 * Mid-carry the scroll lifts above both ends and sits between them on X.
 */
test("a carried scroll lifts above both ends in the middle of the arc", () => {
  const mid = carryPoint(0.5, from, to);
  assert.ok(mid.y > from.y);
  assert.ok(mid.y > to.y);
  assert.ok(mid.x > from.x && mid.x < to.x);
});

/**
 * The carry eases: the start is slower than a straight clock, and the middle is ahead so the landing can slow.
 */
test("a carried scroll eases out of the hand and into the landing", () => {
  const early = carryPoint(0.25, from, to);
  const earlyStraight = from.x + (to.x - from.x) * 0.25;
  assert.ok(early.x < earlyStraight, "the start is slower than a straight clock");
  const late = carryPoint(0.75, from, to);
  const lateStraight = from.x + (to.x - from.x) * 0.75;
  assert.ok(late.x > lateStraight, "the middle is ahead, so the landing can slow down");
});
