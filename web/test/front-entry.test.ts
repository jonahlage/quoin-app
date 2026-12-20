import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FRONT_DOOR_X, FRONT_POST_Z, FRONT_STONE_Z, FRONT_WALL_OUTER, BEDROOM_DOOR_X, ROOM, doorEntryBeats, frontStand, patioWalk, restPoint } from "../src/hall-frame.ts";

const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");

/**
 * Front-door entry steps up, opens outward, walks inside, and stops looking in, with no turn or shut beat.
 */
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

/**
 * The walk up to the door stops at the foot of the steps, still outside, facing the door.
 */
test("the walk up to the door stops at the foot of the steps", () => {
  const beats = doorEntryBeats();
  const step = beats[0];
  assert.equal(step?.kind, "step");
  if (step?.kind !== "step") {
    return;
  }
  // Lowest front step: deck ends 2.55 m out, the last tread is 1.14 m past that and 0.42 m deep.
  const lowestStepOuter = ROOM.front + 2.55 + 1.14 + 0.21;
  assert.ok(step.to.z > lowestStepOuter, "the walk stops past the lowest step, not in the doorway");
  assert.ok(step.to.z < frontStand.z, "it still walks toward the door");
  assert.equal(step.to.x, FRONT_DOOR_X);
  assert.equal(step.look.z, ROOM.front);
});

/**
 * Boot places the camera pulled back from the door with the door-view pitch, not the old gate pitch.
 */
test("the hall opens already pulled back from the door, looking down the path", () => {
  const boot = hall.slice(hall.indexOf("const stance = new Object3D()"), hall.indexOf("scene.add(stance)"));
  assert.match(boot, /doorView\(fallbackFrontDoor\.position, fallbackFrontDoor\.yaw\)/);
  assert.doesNotMatch(boot, /frontStand/);
  const eyes = hall.slice(hall.indexOf("let gazePitch"), hall.indexOf("let snap = true"));
  assert.match(eyes, /DOOR_VIEW_PITCH/);
  assert.doesNotMatch(eyes, /pitchFor\("gate"\)/);
  assert.doesNotMatch(eyes, /gazePitch = null/);
});

/**
 * Front-door entry uses the front beats, covers the room with light, and shows the handmade room only after the walk in.
 */
test("the front door is the entrance, and the light hides the room until the walk is inside", () => {
  const entry = hall.slice(hall.indexOf("async function playDoorEntry"), hall.indexOf("async function goGate"));
  assert.match(entry, /doorEntryBeats\(\)/);
  assert.match(entry, /gazePitch = null/);
  assert.doesNotMatch(entry, /glassEntryBeats\(\)/);
  assert.doesNotMatch(entry, /swingGlassDoors\(true\)/);
  const cover = entry.indexOf("fadeEntryLight(1)");
  const swing = entry.indexOf("swingFrontDoor(true)");
  const reveal = entry.indexOf("fadeEntryLight(0)");
  const inside = entry.lastIndexOf("beginWalk");
  assert.ok(cover >= 0 && swing > cover, "the light is full before the door swings");
  assert.ok(reveal > inside, "the handmade room shows after the walk in");
});

/**
 * Coming in from the side porch keeps a walking lens and clears the gaze pitch before the walk.
 */
test("coming in from the side porch keeps a walking lens", () => {
  const enter = hall.slice(hall.indexOf("async function enterHallIfNeeded"), hall.indexOf("async function goShelf"));
  const side = enter.slice(enter.indexOf("const sideOutside"));
  const walkAt = side.indexOf("beginWalk(");
  const before = side.slice(0, walkAt);
  assert.match(before, /shot = "stand"/);
  assert.match(before, /gazePitch = null/);
});

/**
 * Back from the patio walks through the glass doors to the interior stand, and does not replay the front-door entry.
 */
test("back from the patio returns through the glass doors to the interior stand", () => {
  const start = hall.slice(hall.indexOf("async function goStart"), hall.indexOf("async function goWindow"));
  const porchAt = start.indexOf("sideOutside && !frontOutside");
  assert.ok(porchAt >= 0, "the porch has its own return");
  const porch = start.slice(porchAt, start.indexOf("playDoorEntry"));
  assert.match(porch, /patioWalk\(\)/);
  assert.match(porch, /windowGoal = 0/);
  assert.match(porch, /shot = "stand"/);
  assert.match(porch, /beginWalk\(exit\.via\.x, exit\.via\.z, restPoint\.x, restPoint\.z\)/);
  assert.match(porch, /setView\("start"\)/);
  assert.match(porch, /beginWalk\(restPoint\.x, restPoint\.z, standLook\.x, standLook\.z\)/);
  assert.doesNotMatch(porch, /playDoorEntry/);
  const exit = patioWalk();
  assert.ok(Math.abs(exit.via.z - exit.stand.z) < 1e-9, "the doorway and the rail share a line");
  assert.ok(exit.via.x < ROOM.east && exit.stand.x > ROOM.east);
  assert.ok(restPoint.x < ROOM.east && restPoint.z < ROOM.front && restPoint.z > ROOM.back);
});

/**
 * Coming in from the front door, and leaving the window toward the front, keep a walking lens.
 */
test("coming in from the front door keeps a walking lens", () => {
  const enter = hall.slice(hall.indexOf("async function enterHallIfNeeded"), hall.indexOf("async function goShelf"));
  const enterWalk = enter.indexOf("beginWalk(");
  const enterBefore = enter.slice(0, enterWalk);
  assert.match(enterBefore, /shot = "stand"/);
  assert.match(enterBefore, /gazePitch = null/);
  const win = hall.slice(hall.indexOf("async function goWindow"), hall.indexOf("function scrollInCubbyAlongRay"));
  const front = win.slice(0, win.indexOf("const exit = patioWalk()"));
  const frontWalk = front.indexOf("beginWalk(");
  const frontBefore = front.slice(0, frontWalk);
  assert.match(frontBefore, /shot = "stand"/);
  assert.match(frontBefore, /gazePitch = null/);
});

/**
 * The walk up to a placed door keeps a walking lens and does not switch to the gate view first.
 */
test("the walk up to a placed door keeps a walking lens", () => {
  const placed = hall.slice(hall.indexOf("async function playPlacedEntry"), hall.indexOf("async function swingFrontDoor"));
  const walkAt = placed.indexOf("beginWalk(");
  const before = placed.slice(0, walkAt);
  assert.match(before, /shot = "stand"/);
  assert.match(before, /gazePitch = null/);
  assert.doesNotMatch(before, /setView\("gate"\)/);
});

/**
 * The walk up to the front steps keeps a walking lens until the feet arrive.
 */
test("the walk up to the front steps keeps a walking lens", () => {
  const entry = hall.slice(hall.indexOf("async function playDoorEntry"), hall.indexOf("async function goGate"));
  const stepAt = entry.indexOf('if (beat.kind === "step")');
  assert.ok(stepAt >= 0, "the walk to the steps has its own lens");
  const step = entry.slice(stepAt);
  const walkAt = step.indexOf("beginWalk(");
  const before = step.slice(0, walkAt);
  assert.match(before, /shot = "stand"/);
  assert.match(before, /gazePitch = null/);
});

/**
 * Leaving the porch for the front door keeps a walking lens until the feet arrive.
 */
test("leaving the porch for the front door keeps a walking lens", () => {
  const gate = hall.slice(hall.indexOf("async function goGate"), hall.indexOf("function setGateOpen"));
  const side = gate.slice(gate.indexOf("if (sideOutside)"));
  const walkAt = side.indexOf("beginWalk(");
  const before = side.slice(0, walkAt);
  assert.match(before, /shot = "stand"/);
  assert.match(before, /gazePitch = null/);
});

/**
 * Walking out to the front door keeps a walking lens until the feet arrive, then switches to the gate view.
 */
test("the walk out to the front door keeps a walking lens until the feet arrive", () => {
  const gate = hall.slice(hall.indexOf("async function goGate"), hall.indexOf("function setGateOpen"));
  const inside = gate.slice(gate.indexOf("if (!placedDoor)"));
  const fallbackWalk = inside.indexOf("beginWalk(arrival.stand.x");
  const fallbackBefore = inside.slice(0, fallbackWalk);
  const fallbackStand = fallbackBefore.lastIndexOf('shot = "stand"');
  assert.ok(fallbackStand >= 0 && fallbackWalk - fallbackStand < 240, "the built-in door walk uses the standing lens");
  const fallbackTail = inside.slice(fallbackWalk, inside.indexOf("startCrickets()", fallbackWalk));
  assert.match(fallbackTail, /setView\("gate"\)/);
  const frontWalk = inside.indexOf("beginWalk(frontThreshold.x");
  const frontBefore = inside.slice(inside.indexOf("const alreadyFront"), frontWalk);
  const frontStandAt = frontBefore.lastIndexOf('shot = "stand"');
  assert.ok(frontStandAt >= 0, "the placed door walk uses the standing lens");
  const frontTail = inside.slice(frontWalk, inside.indexOf("startCrickets()", frontWalk));
  assert.match(frontTail, /setView\("gate"\)/);
});

/**
 * The covering light eases on and off with smoothstep.
 */
test("the covering light eases on and off", () => {
  const fade = hall.slice(hall.indexOf("function fadeEntryLight"), hall.indexOf("async function playPlacedEntry"));
  const step = fade.slice(fade.indexOf("const k ="));
  assert.match(step, /smoothstep\(k\)/);
});

/**
 * The glass doors ease open and shut, unless reduced motion snaps them.
 */
test("the glass doors ease open and shut", () => {
  const swingAt = hall.indexOf("const openStep");
  const swing = hall.slice(swingAt, hall.indexOf("setGlassOpen(windowRoot", swingAt));
  assert.match(swing, /windowRaw/);
  assert.match(swing, /windowOpen = reducedMotion\(\) \? windowRaw : smoothstep\(windowRaw\)/);
});

/**
 * The knob sits on the latch, the door shuts with a sound after the walk, and the swing eases.
 */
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

/**
 * The front stone sits outside the interior wall, and the posts sit outside the stone.
 */
test("the front stone skin sits outside the interior wall, and the posts sit outside the stone", () => {
  const stoneInner = FRONT_STONE_Z - 0.06;
  const stoneOuter = FRONT_STONE_Z + 0.06;
  const postInner = FRONT_POST_Z - 0.14;
  assert.ok(stoneInner >= FRONT_WALL_OUTER + 0.015);
  assert.ok(postInner >= stoneOuter + 0.015);
  assert.match(hall, /seam = 0\.04/);
});

/**
 * The cabinet that used to stand in front of the bedroom door is gone.
 */
test("the cabinet in front of the bedroom door is gone", () => {
  const built = hall.slice(hall.indexOf("const CABINET_X"), hall.indexOf("const CABINET_W"));
  assert.match(built, /\[2\.4\]/);
  assert.doesNotMatch(built, /-2\.3/);
});

/**
 * The bedroom door sits about two inches left of its old place.
 */
test("the bedroom door sits about two inches left of where it was", () => {
  assert.ok(BEDROOM_DOOR_X < -2.15);
  assert.ok(Math.abs(BEDROOM_DOOR_X - (-2.15 - 0.05)) < 0.002);
});

/**
 * The near stair posts and their lamps are gone from the front approach.
 */
test("the near stair posts and their lamps are gone", () => {
  const outside = readFileSync(new URL("../src/outside.ts", import.meta.url), "utf8");
  const approach = outside.slice(outside.indexOf("function buildFrontApproach"), outside.indexOf("function buildChimneySmoke"));
  assert.doesNotMatch(approach, /addRailingSconce/);
  assert.doesNotMatch(approach, /-1\.15, deckZ1 \+ 1\.7/);
  assert.doesNotMatch(approach, /1\.15, deckZ1 \+ 1\.7/);
});

/**
 * The front door has no sconce on either side; the wall lantern is the remaining light.
 */
test("the front door has no sconce on either side", () => {
  const placed = hall.slice(hall.indexOf("hearthLantern.light"), hall.indexOf("const PICTURES"));
  assert.doesNotMatch(placed, /doorLanternZ/);
  assert.doesNotMatch(placed, /side \* 1\.05/);
  assert.match(hall, /makeWallLantern\(\)/);
});

/**
 * One lantern is centered on the stone above the front door.
 */
test("one lantern is centered on the stone above the front door", () => {
  const lanterns = readFileSync(new URL("../src/auto-lanterns.ts", import.meta.url), "utf8");
  assert.match(lanterns, /"village-lantern"/);
  assert.match(lanterns, /FRONT_DOOR_X, 2\.58, FRONT_STONE_Z \+ FRONT_STONE_DEPTH \/ 2 \+ 0\.015/);
});

/**
 * The left railing corner carries the trail lantern.
 */
test("the left railing corner carries the trail lantern", () => {
  const lanterns = readFileSync(new URL("../src/auto-lanterns.ts", import.meta.url), "utf8");
  assert.match(lanterns, /"elleta-lantern"/);
  assert.match(lanterns, /-3\.32, 1\.08 \+ WALL_LANTERN_H \/ 2 - 0\.03/);
});

/**
 * A coming soon sign hangs from the bedroom door by two ropes.
 */
test("a coming soon sign hangs from the bedroom door by two ropes", () => {
  const hung = hall.slice(hall.indexOf("coming soon"), hall.indexOf("Shallow bedroom volume"));
  assert.match(hung, /coming soon/);
  assert.match(hung, /hang\.rotation\.z = 0\.12/);
  assert.match(hung, /for \(const side of \[-1, 1\]\)/);
  assert.match(hung, /CylinderGeometry\(0\.004/);
});
