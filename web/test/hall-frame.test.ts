import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Object3D, Quaternion, Vector3 } from "three";
import {
  EYE_CLAMP_M,
  FRONT_DOOR_X,
  ROOM,
  SWAY_M,
  SWAY_ROLL,
  cameraY,
  flameDance,
  lanternFlicker,
  ridgeScale,
  doorThreshold,
  frontLook,
  frontStand,
  frontThreshold,
  lakeRail,
  patioWalk,
  PORCH_OUTER_X,
  porchRoute,
  porchSupportZs,
  restPoint,
  shelfStand,
  blendAngle,
  smoothstep,
  stepGaze,
  tableCenter,
  placedPoint,
  WINDOW_Z,
  windowLook,
  windowStand,
  yawToFace,
  type Gaze,
} from "../src/hall-frame.ts";

/**
 * Motion eases in and out, and a heading turn takes the short way across the wrap.
 */
test("motion eases in and out and a heading turn takes the short way", () => {
  assert.equal(smoothstep(0), 0);
  assert.equal(smoothstep(1), 1);
  assert.ok(smoothstep(0.2) < 0.2);
  assert.ok(smoothstep(0.8) > 0.8);
  const turned = blendAngle(Math.PI - 0.2, -Math.PI + 0.2, 0.5);
  // The short way across ±π lands near π, not near 0.
  assert.ok(Math.abs(turned) > 2.5);
});

/**
 * A floor point stays put until the piece turns, then follows the yaw.
 */
test("a floor point stays put until the piece turns", () => {
  assert.deepEqual(placedPoint({ x: 2, z: -4 }, 0, { x: 0.3, z: 1.2 }), { x: 2.3, z: -2.8 });
  const turned = placedPoint({ x: 0, z: 0 }, Math.PI / 2, { x: 0, z: -2 });
  assert.ok(Math.abs(turned.x + 2) < 1e-9);
  assert.ok(Math.abs(turned.z) < 1e-9);
});

/**
 * The shelf stand is on the negative-X side of the table, both on the floor.
 */
test("the shelf stand is on the negative-X side of the table", () => {
  assert.ok(shelfStand.x < tableCenter.x);
  assert.equal(shelfStand.y, 0);
  assert.equal(tableCenter.y, 0);
});

/**
 * A character facing the shelf stand has a negative-X world forward that points toward the shelf.
 */
test("a character facing the shelf stand has a negative-X world forward", () => {
  assert.ok(restPoint.z > tableCenter.z);
  const dx = shelfStand.x - restPoint.x;
  const dz = shelfStand.z - restPoint.z;
  const len = Math.hypot(dx, dz);
  const body = new Object3D();
  body.rotation.y = yawToFace(restPoint, shelfStand);
  body.updateMatrixWorld(true);
  const forward = new Vector3(0, 0, -1).applyQuaternion(body.quaternion);
  assert.ok(forward.x < 0);
  assert.ok(forward.x * (dx / len) + forward.z * (dz / len) > 0.9);
});

/**
 * The cabin is already there on load; only the buttons drop in, with no swoop or dim.
 */
test("the cabin is already there and only the buttons drop in", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.equal(frontStand.y, 0);
  assert.doesNotMatch(hall, /beginSwoop|arrivalSwoop|kind: "swoop"|is-dim/);
  assert.doesNotMatch(html, /is-dim/);
  assert.doesNotMatch(css, /\.hall-view\.is-dim/);
  assert.match(hall, /dataset\.arrival = "buttons"/);
  assert.match(css, /@keyframes gate-drop/);
});

/**
 * A lantern flame only breathes: it stays lit, does not flare, and still moves.
 */
test("a lantern flame only breathes", () => {
  let low = 1;
  let high = 1;
  for (let step = 0; step < 120; step += 1) {
    const amount = lanternFlicker(step * 0.05, 1.3);
    low = Math.min(low, amount);
    high = Math.max(high, amount);
  }
  assert.ok(high < 1.12, "the flame does not flare");
  assert.ok(low > 0.88, "the flame does not go out");
  assert.ok(high - low > 0.04, "the flame still moves");
});

/**
 * The lantern flame dances enough to see, without strobing past a small swing.
 */
test("the lantern flame dances without strobing", () => {
  let low = 0;
  let high = 0;
  for (let step = 0; step < 160; step += 1) {
    const amount = flameDance(step * 0.04, 0.7);
    low = Math.min(low, amount);
    high = Math.max(high, amount);
  }
  assert.ok(high - low > 0.3, "the flame moves enough to see");
  assert.ok(Math.max(Math.abs(low), high) < 0.4, "the flame does not strobe");
});

/**
 * Mountains are broad soft ridges: much wider than tall, with depth rather than a spike.
 */
test("the mountains are broad soft ridges", () => {
  const body = ridgeScale(34, 11);
  assert.ok(body.x > body.y * 2.2, "a ridge is much wider than it is tall");
  assert.ok(body.z > body.y * 1.4, "the ridge has depth, not a spike");
});

/**
 * The porch stand is outside the doors, the threshold is inside, and the patio view stays back from the rail.
 */
test("the porch stand is outside the doors and the threshold is inside", () => {
  assert.ok(doorThreshold.x < ROOM.east);
  assert.ok(windowStand.x > ROOM.east + 1);
  assert.ok(windowStand.x < ROOM.east + 1.6, "the patio view stays back from the rail");
  assert.equal(doorThreshold.z, WINDOW_Z);
  assert.equal(windowStand.z, WINDOW_Z);
  assert.equal(windowStand.y, 0);
});

/**
 * The front gate stand is outside the centred front door, looking in, and the interior rest point is inside.
 */
test("the front gate stand is outside the centred front door looking in", () => {
  assert.equal(FRONT_DOOR_X, 0);
  assert.equal(frontStand.x, FRONT_DOOR_X);
  assert.equal(frontLook.x, FRONT_DOOR_X);
  assert.ok(frontStand.z > ROOM.front + 5.4, "the stand is at the foot of the steps");
  assert.ok(frontStand.z < ROOM.front + 6.8, "the stand stays close to the door");
  assert.ok(frontLook.z < frontStand.z);
  assert.ok(frontThreshold.z < ROOM.front);
  assert.ok(restPoint.z < ROOM.front);
  assert.ok(Math.abs(restPoint.x - FRONT_DOOR_X) < 0.2);
  const body = new Object3D();
  body.rotation.y = yawToFace(frontStand, frontLook);
  body.updateMatrixWorld(true);
  const forward = new Vector3(0, 0, -1).applyQuaternion(body.quaternion);
  assert.ok(forward.z < -0.9);
});

/**
 * Opening the glass doors walks through the opening and stops at the rail, looking out at the valley.
 */
test("opening the glass doors walks through the opening and stops at the rail", () => {
  const exit = patioWalk();
  assert.equal(exit.via.z, WINDOW_Z);
  assert.equal(exit.stand.z, WINDOW_Z);
  assert.ok(exit.via.x < ROOM.east, "the doorway is still inside");
  assert.equal(exit.stand.z, lakeRail.z);
  assert.ok(exit.stand.x < lakeRail.x, "the stop is just inside the rail");
  assert.ok(exit.stand.x > lakeRail.x - 1, "the stop stays at the railing edge");
  assert.ok(exit.stand.x > windowStand.x, "the stop is further out than the old porch stand");
  assert.ok(Math.abs(lakeRail.x - (PORCH_OUTER_X - 0.22)) < 0.001, "the rail is the lake edge");
  assert.ok(exit.look.x > exit.stand.x, "the camera looks out at the valley");
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const walk = hall.slice(hall.indexOf("async function goWindow"), hall.indexOf("function scrollInCubbyAlongRay"));
  assert.match(walk, /patioWalk\(\)/);
  assert.match(walk, /beginWalk\(exit\.via\.x, exit\.via\.z, exit\.stand\.x, exit\.stand\.z\)/);
  assert.match(walk, /beginWalk\(exit\.stand\.x, exit\.stand\.z, exit\.look\.x, exit\.look\.z\)/);
  assert.match(walk, /if \(!sideOutside\)/);
  assert.doesNotMatch(walk, /beginWalk\(windowStand/);
  const beforeOpen = walk.slice(0, walk.indexOf("windowGoal = 1"));
  assert.match(beforeOpen, /setView\("window"\)/);
  assert.match(beforeOpen, /easeYaw/);
  assert.match(hall, /dataset\.feetX/);
});

/**
 * The patio walk crosses only after the glass doors are open, both going out and coming back.
 */
test("the patio walk crosses only after the glass doors are open", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const walk = hall.slice(hall.indexOf("async function goWindow"), hall.indexOf("function scrollInCubbyAlongRay"));
  const cross = walk.indexOf("beginWalk(exit.stand.x, exit.stand.z");
  assert.ok(cross > 0, "the porch walk starts at the doorway");
  const beforeCross = walk.slice(0, cross);
  assert.match(beforeCross, /waitForGlassOpen/);
  const start = hall.slice(hall.indexOf("async function goStart"), hall.indexOf("async function goWindow"));
  const porch = start.slice(start.indexOf("sideOutside && !frontOutside"), start.indexOf("playDoorEntry"));
  const backCross = porch.indexOf("beginWalk(exit.via.x, exit.via.z");
  assert.ok(backCross > 0, "Back from the patio walks to the doorway");
  assert.match(porch.slice(0, backCross), /waitForGlassOpen/);
  const hold = hall.slice(hall.indexOf("async function waitForGlassOpen"), hall.indexOf("async function goWindow"));
  assert.match(hold, /windowOpen/);
  assert.match(hold, /windowGoal = 1/);
});

/**
 * The window is on positive X, and that heading looks along positive X.
 */
test("the window is on positive X and that heading looks along positive X", () => {
  assert.ok(windowStand.x > tableCenter.x);
  assert.ok(windowLook.x > windowStand.x);
  const body = new Object3D();
  body.rotation.y = yawToFace(windowStand, windowLook);
  body.updateMatrixWorld(true);
  const forward = new Vector3(0, 0, -1).applyQuaternion(body.quaternion);
  assert.ok(forward.x > 0.9);
});

/**
 * The porch roof is carried by three evenly spaced posts, with no wall lantern on the porch.
 */
test("the porch roof is carried by three evenly spaced posts", () => {
  const zs = porchSupportZs(-2.54, 3.9);
  assert.equal(zs.length, 3);
  const [near, mid, far] = zs;
  assert.ok(near !== undefined && mid !== undefined && far !== undefined);
  assert.ok(Math.abs(mid - near - (far - mid)) < 1e-9);
  assert.ok(mid > near && far > mid);
  const outside = readFileSync(new URL("../src/outside.ts", import.meta.url), "utf8");
  const porch = outside.slice(outside.indexOf("function buildPorch"), outside.indexOf("function buildTerrain"));
  assert.match(porch, /porchSupportZs/);
  assert.match(porch, /PORCH_WRAP_Z/);
  assert.doesNotMatch(porch, /makeWallLantern/);
  assert.doesNotMatch(porch, /lanternChamber/);
  assert.doesNotMatch(porch, /lanternHost/);
  assert.doesNotMatch(porch, /postXs/);
  const frame = readFileSync(new URL("../src/hall-frame.ts", import.meta.url), "utf8");
  assert.match(frame, /PORCH_WRAP_Z = ROOM\.back - 0\.72/);
});

/**
 * Walking the porch route never lifts the camera through the door lintel, even if the wanted height runs away.
 */
test("walking the porch route never lifts the camera through the door lintel", () => {
  const route = porchRoute();
  assert.ok(route.length > 8);
  assert.ok(route.some((point) => point.x > ROOM.east));
  assert.ok(route.every((point) => point.floorY === 0));
  let gaze: Gaze = { eye: 1.8, sway: 0, roll: 0, gait: 0, phase: 0 };
  let peak = 0;
  for (let lap = 0; lap < 4; lap += 1) {
    for (const point of route) {
      // A runaway wanted height, the way the old bob climbed, must still stop.
      gaze = stepGaze(gaze, point.floorY, 5, 1.4, 1 / 30, false);
      const y = cameraY(point.floorY, gaze.eye);
      peak = Math.max(peak, y);
      assert.ok(y <= EYE_CLAMP_M, `camera Y ${y} at x ${point.x.toFixed(2)}`);
      assert.ok(Math.abs(gaze.sway) <= SWAY_M + 1e-9);
      assert.ok(Math.abs(gaze.roll) <= SWAY_ROLL + 1e-9);
    }
  }

  assert.ok(peak <= EYE_CLAMP_M);
  assert.ok(Math.abs(gaze.eye - EYE_CLAMP_M) < 0.01);
  const settled = gaze.eye;
  for (let frame = 0; frame < 90; frame += 1) {
    gaze = stepGaze(gaze, 0, 1.8, 1.4, 1 / 30, false);
    assert.ok(cameraY(0, gaze.eye) <= EYE_CLAMP_M);
  }

  // Side sway does not move the camera up and down.
  gaze = stepGaze(gaze, 0, settled, 1.4, 1 / 30, true);
  const flat = gaze.eye;
  for (let frame = 0; frame < 60; frame += 1) {
    gaze = stepGaze(gaze, 0, settled, 1.4, 1 / 30, false);
    assert.ok(Math.abs(gaze.eye - flat) < 1e-6);
  }
});

/**
 * A raised floor still keeps the head under the lintel.
 */
test("a raised floor still keeps the head under the lintel", () => {
  let gaze: Gaze = { eye: 1.8, sway: 0, roll: 0, gait: 0, phase: 0 };
  gaze = stepGaze(gaze, 0.5, 1.8, 0, 1, true);
  assert.ok(cameraY(0.5, gaze.eye) <= EYE_CLAMP_M);
});

/**
 * A camera parented to the heading uses that same forward as the stance.
 */
test("a camera parented to the heading uses that same forward", () => {
  const stance = new Object3D();
  stance.rotation.y = yawToFace(restPoint, shelfStand);
  const eyes = new Object3D();
  stance.add(eyes);
  stance.updateMatrixWorld(true);
  const heading = new Vector3(0, 0, -1).applyQuaternion(stance.quaternion);
  const cameraForward = new Vector3(0, 0, -1).applyQuaternion(
    eyes.getWorldQuaternion(new Quaternion()),
  );
  assert.ok(heading.x < 0);
  assert.ok(cameraForward.dot(heading) > 0.999);
});

/**
 * The walk to the table keeps the room lens until the feet arrive.
 */
test("the walk to the table keeps the room lens until the feet arrive", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const go = hall.slice(hall.indexOf("async function goTable"), hall.indexOf("function applyCrossing"));
  const walkAt = go.indexOf("walkToTable()");
  const viewAt = go.indexOf('setView("table")');
  assert.ok(walkAt >= 0 && viewAt > walkAt, "the table lens waits until the walk has finished");
});

/**
 * The walk to the shelf keeps a walking lens until the feet arrive.
 */
test("the walk to the shelf keeps a walking lens until the feet arrive", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const go = hall.slice(hall.indexOf("async function goShelf"), hall.indexOf("function deskPoint"));
  const walkAt = go.indexOf("beginWalk(");
  const viewAt = go.indexOf('setView("shelf")');
  const before = go.slice(0, walkAt);
  assert.match(before, /shot = "stand"/);
  assert.ok(walkAt >= 0 && viewAt > walkAt, "the shelf lens waits until the walk has finished");
});

/**
 * Shelving a scroll keeps a walking lens until the feet arrive, then switches to the shelf lens.
 */
test("shelving a scroll keeps a walking lens until the feet arrive", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const shelve = hall.slice(hall.indexOf("async function shelveOpen"), hall.indexOf("async function browse"));
  const walkAt = shelve.indexOf("beginWalk(");
  const before = shelve.slice(0, walkAt);
  const after = shelve.slice(walkAt);
  assert.match(before, /shot = "stand"/);
  assert.match(after, /shot = "shelf"/);
});

/**
 * Looking up from the page keeps a walking lens until the feet arrive, then switches to the table lens.
 */
test("looking up from the page keeps a walking lens until the feet arrive", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const leave = hall.slice(hall.indexOf("async function leavePage"), hall.indexOf("function refreshPickables"));
  const walkAt = leave.indexOf("walkToTable()");
  const before = leave.slice(0, walkAt);
  const after = leave.slice(walkAt);
  assert.match(before, /shot = "stand"/);
  assert.match(after, /shot = "table"/);
});
