import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { knifeDrop, sealPress, sealRollPose, sealUnrollPose } from "../src/seal-roll.ts";

/**
 * The stamp eases onto the wax, holds, and eases back up; the hall uses sealPress rather than a straight clock.
 */
test("the stamp eases onto the wax and back up", () => {
  assert.equal(sealPress(0), 0);
  assert.equal(sealPress(0.35), 1);
  assert.equal(sealPress(0.5), 1);
  assert.equal(sealPress(0.62), 1);
  assert.equal(sealPress(1), 0);
  assert.ok(sealPress(0.35 * 0.25) < 0.25, "the drop starts slower than a straight press");
  assert.ok(1 - sealPress(0.62 + 0.38 * 0.25) < 0.25, "the lift starts slower than a straight press");
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const seal = hall.slice(hall.indexOf("function applySeal"), hall.indexOf("function moveBird"));
  assert.match(seal, /sealPress\(/);
  assert.doesNotMatch(seal, /k \/ 0\.35/);
});

/**
 * The sheet rolls up from the near edge, never unrolls during the roll, and the camera stays still at the table.
 */
test("the sheet rolls up from the near edge and the camera stays still", () => {
  const start = sealRollPose(0);
  assert.equal(start.roll, 0);
  assert.equal(start.sheetVisible, true);
  assert.equal(start.tubeVisible, false);
  assert.ok(start.sheetScale > 0.9);
  assert.equal(start.sheetShift, 0);
  assert.ok(start.tubeAlong > 0.4);

  const early = sealRollPose(0.2);
  assert.ok(early.tubeVisible);
  assert.ok(early.sheetScale < start.sheetScale);
  assert.ok(early.sheetShift < start.sheetShift);
  assert.ok(early.tubeAlong < start.tubeAlong);
  assert.ok(early.tubeAlong > 0);

  const done = sealRollPose(1);
  assert.equal(done.roll, 1);
  assert.equal(done.sheetVisible, false);
  assert.equal(done.tubeVisible, true);
  assert.equal(done.tubeAlong, 0);

  let previous = sealRollPose(0);
  for (let step = 1; step <= 8; step += 1) {
    const pose = sealRollPose(step / 10);
    // Roll only advances; the sheet only shrinks and shifts toward the near edge.
    assert.ok(pose.roll >= previous.roll - 1e-9);
    assert.ok(pose.sheetScale <= previous.sheetScale + 1e-9);
    assert.ok(pose.sheetShift <= previous.sheetShift + 1e-9);
    previous = pose;
  }

  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const seal = hall.slice(hall.indexOf("function applySeal"), hall.indexOf("function moveBird"));
  assert.match(seal, /sealRollPose/);
  assert.match(seal, /sheetShift \* SCROLL_DEPTH/);
  assert.doesNotMatch(seal, /stance\.|camera\.|beginWalk/);
  const roll = hall.slice(hall.indexOf("async function rollAndSeal"), hall.indexOf("async function deliverScroll"));
  assert.doesNotMatch(roll, /beginWalk/);
  const back = roll.indexOf("walkToTable()");
  const stamp = roll.indexOf('beginTimed("seal"');
  assert.ok(back >= 0 && stamp > back, "the roll is watched from the table stand");
  assert.match(hall, /scrollBody = lambert\(0xe7d3a8/);
});

/**
 * The knife eases down onto the wax, never jumps, and is down before the wax breaks.
 */
test("the knife lowers onto the wax instead of jumping", () => {
  assert.equal(knifeDrop(0), 0);
  assert.equal(knifeDrop(1), 1);
  assert.ok(knifeDrop(0.25) < 0.25);
  assert.ok(knifeDrop(0.75) > 0.75);
  let previous = knifeDrop(0);
  for (let step = 1; step <= 8; step += 1) {
    const drop = knifeDrop(step / 8);
    assert.ok(drop >= previous - 1e-9);
    previous = drop;
  }
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const seal = hall.slice(hall.indexOf("async function breakSeal"), hall.indexOf("async function readPage"));
  const wax = seal.indexOf("scroll.wax.visible = false");
  const dropAt = seal.indexOf("await lowerKnife");
  assert.ok(dropAt >= 0 && wax > dropAt, "the knife is down before the wax breaks");
  assert.doesNotMatch(seal.slice(0, wax), /position\.set\(low/);
  const lower = hall.slice(hall.indexOf("function lowerKnife"), hall.indexOf("async function breakSeal"));
  assert.match(lower, /knifeDrop/);
});

/**
 * The knife unrolls from the far edge down, the camera stays still, and opening a held scroll paints ink then breaks the seal.
 */
test("the knife unrolls from the far edge down, and the camera stays still", () => {
  const closed = sealUnrollPose(0);
  assert.equal(closed.sheetVisible, false);
  assert.equal(closed.tubeAlong, 0);
  const mid = sealUnrollPose(0.45);
  const open = sealUnrollPose(1);
  assert.equal(open.sheetVisible, true);
  assert.ok(open.sheetScale > mid.sheetScale);
  assert.ok(mid.sheetShift < open.sheetShift);
  assert.ok(Math.abs(open.sheetShift) < 1e-9);
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const unroll = hall.slice(hall.indexOf("function applyUnroll"), hall.indexOf("function applySeal"));
  assert.match(unroll, /sealUnrollPose/);
  assert.doesNotMatch(unroll, /stance\.|camera\.|beginWalk/);
  const knife = hall.slice(hall.indexOf("async function breakSeal"), hall.indexOf("async function readPage"));
  assert.match(knife, /beginTimed\("unroll"/);
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const held = main.slice(main.indexOf("async function openHeld"), main.indexOf("async function openArrival"));
  assert.doesNotMatch(held, /readPage/);
  assert.match(held, /paintHallInk\(\)[\s\S]*breakSeal/);
});

/**
 * Walking onto the page keeps the table lens until the feet arrive.
 */
test("the walk onto the page keeps the table lens until the feet arrive", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const read = hall.slice(hall.indexOf("async function readPage"), hall.indexOf("async function leavePage"));
  const walkAt = read.indexOf("beginWalk(");
  const viewAt = read.indexOf('setView("page")');
  assert.ok(walkAt >= 0 && viewAt > walkAt, "the page lens waits until the walk has finished");
});

/**
 * Sealing from the page keeps a walking lens until the feet arrive, then watches the roll from the table.
 */
test("sealing from the page keeps a walking lens until the feet arrive", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const roll = hall.slice(hall.indexOf("async function rollAndSeal"), hall.indexOf("async function deliverScroll"));
  const walkAt = roll.indexOf("walkToTable()");
  const before = roll.slice(0, walkAt);
  const after = roll.slice(walkAt);
  const stamp = after.indexOf('beginTimed("seal"');
  const frame = after.indexOf('shot = "table"');
  assert.match(before, /shot = fromPage \? "stand" : "table"/);
  assert.ok(frame >= 0 && stamp > frame, "the roll is watched from the table stand");
});
