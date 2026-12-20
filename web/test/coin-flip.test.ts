import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { coinFlip } from "../src/coin-flip.ts";

/**
 * True when a turn count lands on the same face the coin left.
 */
function sameFace(turns: number): boolean {
  return Math.abs(turns - Math.round(turns)) < 1e-9;
}

/**
 * At the start and the end of a flip the coin sits on the table, keeps its rest yaw, and shows the same face.
 */
test("a coin starts and lands on its resting face", () => {
  const rest = 0.4;
  for (const k of [0, 1]) {
    const pose = coinFlip(k, rest);
    assert.equal(pose.height, 0);
    assert.equal(pose.y, rest);
    assert.equal(pose.z, 0);
    // Two full turns is a whole number of revolutions, so the same face is down.
    assert.ok(sameFace(pose.x / (Math.PI * 2)), "the end-over-end turn finishes on the same face");
  }
});

/**
 * Mid-flip the coin is in the air, the tumble eases in, and the hall uses coinFlip rather than a five-turn spin.
 */
test("a coin eases into the tumble and is in the air in the middle", () => {
  const mid = coinFlip(0.5, 0);
  assert.ok(mid.height > 0.5);
  const early = coinFlip(0.25, 0);
  const landed = coinFlip(1, 0);
  assert.ok(early.x < landed.x * 0.25, "the start is slower than a straight clock");
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const coins = hall.slice(hall.indexOf("function updateCoins"), hall.indexOf("function updateScrollPop"));
  assert.match(coins, /coinFlip\(/);
  // Five half-turns would land the other face; the flip must keep the same face.
  assert.doesNotMatch(coins, /Math\.PI \* 5/);
});
