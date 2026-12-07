import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sealRollPose, sealUnrollPose } from "../src/seal-roll.ts";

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
  assert.match(hall, /scrollBody = lambert\(0xe7d3a8/);
});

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
