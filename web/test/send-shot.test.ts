import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sendPose } from "../src/send-shot.ts";
import { selectedRecipient, sendRecipients, setSendRecipients } from "../src/send-picker.ts";

/**
 * The send shot looks up, then pans, then follows, never going backward, and the hall moves the raven rather than the door.
 */
test("the raven approaches, waits, then leaves, and the camera stays on it", () => {
  const start = sendPose(0);
  assert.equal(start.lookUp, 0);
  assert.equal(start.pan, 0);
  assert.equal(start.follow, 0);
  const end = sendPose(1);
  assert.equal(end.lookUp, 1);
  assert.equal(end.pan, 1);
  assert.equal(end.follow, 1);
  let previous = sendPose(0);
  for (let step = 1; step <= 20; step += 1) {
    const pose = sendPose(step / 20);
    assert.ok(pose.lookUp >= previous.lookUp - 1e-9);
    assert.ok(pose.pan >= previous.pan - 1e-9);
    assert.ok(pose.follow >= previous.follow - 1e-9);
    previous = pose;
  }

  // Early in the shot the head looks up before the pan or the follow begin.
  const rising = sendPose(0.2);
  assert.ok(rising.lookUp > 0.5);
  assert.equal(rising.pan, 0);
  assert.equal(rising.follow, 0);
  const panning = sendPose(0.5);
  assert.equal(panning.lookUp, 1);
  assert.ok(panning.pan > 0.4);
  assert.equal(panning.follow, 0);
  const following = sendPose(0.8);
  assert.ok(following.follow > 0.4);
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const flight = hall.slice(hall.indexOf("function applySend"), hall.indexOf("function applyTimed"));
  assert.match(flight, /raven\.position/);
  assert.doesNotMatch(flight, /doorThreshold/);
});

/**
 * After the raven leaves, the head eases back with blendAngle rather than snapping to the table stand.
 */
test("after the raven leaves, the head turns back instead of snapping", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const send = hall.slice(hall.indexOf("async function deliverScroll"), hall.indexOf("function finishSend"));
  const tail = send.slice(send.indexOf("finally"));
  assert.match(tail, /easeYaw/);
  assert.doesNotMatch(tail, /standAtTable\(\)/);
  const turn = hall.slice(hall.indexOf("function stepTurn"), hall.indexOf("function applySeal"));
  assert.match(turn, /blendAngle/);
  assert.match(turn, /smoothstep/);
});

/**
 * Sending from the page steps back to the table with a standing lens before the raven leaves.
 */
test("sending from the page steps back before the raven leaves", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const send = hall.slice(hall.indexOf("async function deliverScroll"), hall.indexOf("function finishSend"));
  const standAt = send.indexOf("standAtTable()");
  const before = send.slice(0, standAt);
  const lensAt = before.indexOf('shot = "stand"');
  const walkAt = before.indexOf("walkToTable()");
  assert.match(before, /fromPage/);
  assert.ok(lensAt >= 0 && walkAt > lensAt, "the step back uses the standing lens");
});

/**
 * The recipient picker starts empty, can be filled, and can be cleared again.
 */
test("the recipient picker starts empty and can be filled later", () => {
  assert.deepEqual(sendRecipients(), []);
  assert.equal(selectedRecipient(), null);
  setSendRecipients([{ id: "000g-40r4-0m30-e209", label: "Ada" }]);
  assert.equal(sendRecipients().length, 1);
  setSendRecipients([]);
});
