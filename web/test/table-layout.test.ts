import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  COIN_STACKS,
  COIN_XZ,
  coinsSeparated,
  INK_XZ,
  MUG_XZ,
  RAVEN_XZ,
  SCROLL_DEPTH,
  SCROLL_WIDTH,
  SCROLL_XZ,
  TABLE_RADIUS,
} from "../src/table-layout.ts";

/**
 * True when a point sits on the table top, a little in from the rim.
 */
function inside(x: number, z: number): boolean {
  return Math.hypot(x, z) < TABLE_RADIUS - 0.05;
}

/**
 * The scroll sits in the near middle, is taller toward the sitter, and stays on the table.
 */
test("the scroll sits in the near middle and is taller toward the sitter", () => {
  assert.ok(Math.abs(SCROLL_XZ.x) < 0.05);
  assert.ok(SCROLL_XZ.z > 0.12 && SCROLL_XZ.z < 0.4);
  assert.ok(SCROLL_DEPTH > SCROLL_WIDTH * 1.2);
  assert.ok(inside(SCROLL_XZ.x, SCROLL_XZ.z));
});

/**
 * Distance from a point to the table rim.
 */
function rimMargin(x: number, z: number): number {
  return TABLE_RADIUS - Math.hypot(x, z);
}

/**
 * The raven perch is far-left, behind the coins, and still a margin in from the rim.
 */
test("the raven perch is far-left and above the coins", () => {
  const fromLeft = RAVEN_XZ.x - -TABLE_RADIUS;
  assert.ok(fromLeft > TABLE_RADIUS * 0.25 && fromLeft < TABLE_RADIUS * 0.6);
  assert.ok(RAVEN_XZ.z < -0.3);
  assert.ok(COIN_XZ.every((coin) => RAVEN_XZ.z < coin.z - 0.2));
  assert.ok(COIN_STACKS.every((stack) => RAVEN_XZ.z < stack.z - 0.2));
  assert.ok(rimMargin(RAVEN_XZ.x, RAVEN_XZ.z) >= 0.18);
});

/**
 * A few coin stacks stand at different heights and are not coins the traveler can flip.
 */
test("a few coin stacks stand at different heights and are not coins you can flip", () => {
  assert.ok(COIN_STACKS.length >= 3 && COIN_STACKS.length <= 4);
  const heights = COIN_STACKS.map((stack) => stack.count);
  assert.equal(new Set(heights).size, heights.length);
  assert.ok(heights.every((count) => count >= 2 && count <= 6));
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const built = hall.slice(hall.indexOf("for (const pile of COIN_STACKS)"), hall.indexOf("const pressStamp"));
  assert.match(built, /pile\.count/);
  // Stacks must not be pickable coins.
  assert.doesNotMatch(built, /kind = "coin"/);
  assert.doesNotMatch(built, /pickables/);
});

/**
 * Exactly three single coins sit just right of the stacks, stay apart, and can be flipped.
 */
test("exactly three single coins sit just right of the stacks and can be flipped", () => {
  assert.equal(COIN_XZ.length, 3);
  assert.ok(COIN_XZ.every((coin) => coin.x < -0.5 && rimMargin(coin.x, coin.z) >= 0.18));
  const rightOfStacks = COIN_STACKS.every((stack) => COIN_XZ.every((coin) => coin.x > stack.x));
  assert.equal(rightOfStacks, true);
  let nearest = Infinity;
  for (let i = 0; i < COIN_XZ.length; i += 1) {
    for (let j = i + 1; j < COIN_XZ.length; j += 1) {
      const a = COIN_XZ[i];
      const b = COIN_XZ[j];
      if (!a || !b) {
        continue;
      }
      nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.z - b.z));
    }
  }
  assert.ok(nearest > 0.3);
  const zs = COIN_XZ.map((coin) => coin.z);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 0.25);
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const loose = hall.slice(hall.indexOf("const coinHomes"), hall.indexOf("for (const pile of COIN_STACKS)"));
  assert.match(loose, /kind = "coin"/);
  assert.match(loose, /COIN_XZ/);
});

/**
 * Ink sits right of the scroll, and the mug sits lower-right of the ink, both on the table.
 */
test("ink is right of the scroll and the mug is lower-right of that", () => {
  assert.ok(INK_XZ.x > SCROLL_WIDTH / 2 + 0.15);
  assert.ok(INK_XZ.x > 0.45 && INK_XZ.x < 0.8);
  assert.ok(INK_XZ.z < SCROLL_XZ.z);
  assert.ok(MUG_XZ.x > 0.5 && MUG_XZ.z > 0.5);
  assert.ok(MUG_XZ.z > INK_XZ.z + 0.4);
  assert.ok(Math.hypot(MUG_XZ.x, MUG_XZ.z) > Math.hypot(INK_XZ.x, INK_XZ.z));
  assert.ok(inside(INK_XZ.x, INK_XZ.z));
  assert.ok(rimMargin(MUG_XZ.x, MUG_XZ.z) >= 0.18);
});

/**
 * The coin stacks sit close together in a tight cluster, and coins do not overlap.
 */
test("the coin stacks sit close together", () => {
  let farthest = 0;
  for (let i = 0; i < COIN_STACKS.length; i += 1) {
    for (let j = i + 1; j < COIN_STACKS.length; j += 1) {
      const a = COIN_STACKS[i];
      const b = COIN_STACKS[j];
      if (!a || !b) {
        continue;
      }
      farthest = Math.max(farthest, Math.hypot(a.x - b.x, a.z - b.z));
    }
  }
  assert.ok(farthest < 0.28);
  const first = COIN_STACKS[0];
  const second = COIN_STACKS[1];
  const third = COIN_STACKS[2];
  assert.ok(first && second && third);
  assert.ok(Math.abs(second.x - first.x - 0.1) < 0.001 && Math.abs(second.z - first.z - 0.18) < 0.001);
  assert.ok(Math.abs(third.x - first.x - 0.2) < 0.001 && Math.abs(third.z - first.z) < 0.001);
  assert.equal(coinsSeparated(), true);
});

/**
 * Coins do not overlap, and a finished flip lands the coin on its own home centre.
 */
test("coins do not overlap, and a flip lands on its own centre", () => {
  assert.equal(coinsSeparated(), true);
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const landing = hall.slice(hall.indexOf("if (k < 1)"), hall.indexOf("coin.flipMs = 0"));
  assert.match(landing, /coin\.mesh\.position\.copy\(coin\.home\)/);
});

/**
 * Nothing on the table is placed in the far-right corner.
 */
test("the far-right of the table stays clear", () => {
  const placed = [SCROLL_XZ, RAVEN_XZ, INK_XZ, MUG_XZ, ...COIN_XZ, ...COIN_STACKS];
  for (const spot of placed) {
    const farRight = spot.x > 0.35 && spot.z < -0.25;
    assert.equal(farRight, false);
  }
});
