import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FRONT_POST_Z, FRONT_STONE_Z, FRONT_WALL_OUTER, BEDROOM_DOOR_X, ROOM, doorEntryBeats, glassEntryBeats, frontStand, restPoint } from "../src/hall-frame.ts";

const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");

test("entering the front door steps up, opens outward, and stops inside looking in", () => {
  const beats = doorEntryBeats();
  assert.deepEqual(beats.map((beat) => beat.kind), ["step", "open", "enter", "stance"]);
  assert.equal(beats.some((beat) => beat.kind === "turn" || beat.kind === "shut"), false);

  const step = beats[0];
  const enter = beats[2];
  const stance = beats[3];
  assert.equal(step?.kind, "step");
  assert.equal(enter?.kind, "enter");
  assert.equal(stance?.kind, "stance");
  if (step?.kind !== "step" || enter?.kind !== "enter" || stance?.kind !== "stance") {
    return;
  }

  assert.ok(step.to.z < frontStand.z, "the first step moves toward the door");
  assert.ok(step.to.z > ROOM.front, "the lean happens outside");
  assert.ok(enter.to.z < ROOM.front, "the walk crosses the threshold");
  assert.equal(enter.to.x, restPoint.x);
  assert.equal(enter.to.z, restPoint.z);
  assert.equal(stance.to.x, restPoint.x);
  assert.equal(stance.to.z, restPoint.z);
  assert.ok(stance.look.z < stance.to.z, "the last beat is the interior stance, looking in");
  assert.ok(enter.look.z < enter.to.z, "the walk in already faces the room, not the door");
});

test("the glass pair is the entrance, outside the east wall and then inside", () => {
  const beats = glassEntryBeats();
  assert.deepEqual(beats.map((beat) => beat.kind), ["step", "open", "enter", "stance"]);
  const step = beats[0];
  const enter = beats[2];
  assert.equal(step?.kind, "step");
  assert.equal(enter?.kind, "enter");
  if (step?.kind !== "step" || enter?.kind !== "enter") {
    return;
  }
  assert.ok(step.to.x > ROOM.east, "the step is outside the glass doors");
  assert.ok(enter.to.z < ROOM.front, "the walk ends inside");
  const entry = hall.slice(hall.indexOf("async function playDoorEntry"), hall.indexOf("async function goGate"));
  assert.match(entry, /glassEntryBeats\(\)/);
  assert.match(entry, /swingGlassDoors\(true\)/);
  assert.doesNotMatch(entry, /swingFrontDoor\(true\)/);
});

test("the knob is on the latch, and the door shuts with a sound after the walk", () => {
  const leaf = hall.slice(hall.indexOf("const hinge = new Group()"), hall.indexOf("const winX"));
  assert.match(leaf, /hinge\.position\.set\(dx \+ DOOR_W \/ 2/);
  assert.match(leaf, /hinge\.scale\.x = -1/);
  assert.match(leaf, /const latchX = DOOR_W \* 0\.82/);
  assert.match(leaf, /knob\.position\.set\(latchX/);
  assert.doesNotMatch(leaf, /knob\.position\.set\(0\.12/);
  const entry = hall.slice(hall.indexOf("async function playDoorEntry"), hall.indexOf("async function goGate"));
  assert.match(entry, /frontDoorOpen = 0/);
  assert.match(entry, /hooks\.onDoorShut\(\)/);
  assert.doesNotMatch(entry, /swingFrontDoor\(false\)/);
  const swingAt = hall.indexOf("const doorStep");
  const swing = hall.slice(swingAt, hall.indexOf("if (frontLeaf)", swingAt));
  assert.match(swing, /smoothstep\(frontDoorRaw\)/);
  assert.match(hall, /frontLeaf\.rotation\.y = 1\.5 \* frontDoorOpen/);
  assert.doesNotMatch(hall, /1\.25 \* frontDoorOpen/);
  assert.doesNotMatch(swing, /0\.015/);
  const open = hall.slice(hall.indexOf("async function swingFrontDoor"), hall.indexOf("async function playDoorEntry"));
  assert.doesNotMatch(open, /leanGoal|gazePitch/);
  const eyes = hall.slice(hall.indexOf("function frameEyes"), hall.indexOf("function setView"));
  assert.match(eyes, /entrySteady \? 0 : gaze\.roll/);
});

test("the front stone skin sits outside the interior wall, and the posts sit outside the stone", () => {
  const stoneInner = FRONT_STONE_Z - 0.06;
  const stoneOuter = FRONT_STONE_Z + 0.06;
  const postInner = FRONT_POST_Z - 0.14;
  assert.ok(stoneInner >= FRONT_WALL_OUTER + 0.015);
  assert.ok(postInner >= stoneOuter + 0.015);
  assert.match(hall, /seam = 0\.04/);
});

test("the cabinet in front of the bedroom door is gone", () => {
  const built = hall.slice(hall.indexOf("const CABINET_X"), hall.indexOf("const CABINET_W"));
  assert.match(built, /\[2\.4\]/);
  assert.doesNotMatch(built, /-2\.3/);
});

test("the bedroom door sits about two inches left of where it was", () => {
  assert.ok(BEDROOM_DOOR_X < -2.15);
  assert.ok(Math.abs(BEDROOM_DOOR_X - (-2.15 - 0.05)) < 0.002);
});

test("the near stair posts and their lamps are gone", () => {
  const outside = readFileSync(new URL("../src/outside.ts", import.meta.url), "utf8");
  const approach = outside.slice(outside.indexOf("function buildFrontApproach"), outside.indexOf("function buildChimneySmoke"));
  assert.doesNotMatch(approach, /addRailingSconce/);
  assert.doesNotMatch(approach, /-1\.15, deckZ1 \+ 1\.7/);
  assert.doesNotMatch(approach, /1\.15, deckZ1 \+ 1\.7/);
});

test("the front door has no sconce on either side", () => {
  const placed = hall.slice(hall.indexOf("hearthLantern.light"), hall.indexOf("const PICTURES"));
  assert.doesNotMatch(placed, /doorLanternZ/);
  assert.doesNotMatch(placed, /side \* 1\.05/);
  assert.match(hall, /makeWallLantern\(\)/);
});

test("one lantern is centered on the stone above the front door", () => {
  const outside = readFileSync(new URL("../src/outside.ts", import.meta.url), "utf8");
  const approach = outside.slice(outside.indexOf("function buildFrontApproach"), outside.indexOf("function buildChimneySmoke"));
  assert.match(approach, /aboveDoor = makeWallLantern\(\)/);
  assert.match(approach, /aboveDoor\.root\.position\.set\(FRONT_DOOR_X, 2\.58/);
});

test("the left railing corner carries the lantern with no wall bracket", () => {
  const outside = readFileSync(new URL("../src/outside.ts", import.meta.url), "utf8");
  const approach = outside.slice(outside.indexOf("function buildFrontApproach"), outside.indexOf("function buildChimneySmoke"));
  assert.match(approach, /cornerLantern = makeWallLantern\(false\)/);
  assert.match(approach, /cornerLantern\.root\.position\.set\(-3\.32/);
});

test("a coming soon sign hangs from the bedroom door by two ropes", () => {
  const hung = hall.slice(hall.indexOf("coming soon"), hall.indexOf("Shallow bedroom volume"));
  assert.match(hung, /coming soon/);
  assert.match(hung, /hang\.rotation\.z = 0\.12/);
  assert.match(hung, /for \(const side of \[-1, 1\]\)/);
  assert.match(hung, /CylinderGeometry\(0\.004/);
});
