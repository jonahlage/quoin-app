import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { frontStand } from "../src/hall-frame.ts";
import { TERRAIN_N, TERRAIN_STEP, TERRAIN_X0, TERRAIN_Z0 } from "../src/terrain.ts";
import {
  BUILDER_START,
  applyFly,
  flyFromKeys,
  focusOnTarget,
  focusPoint,
  holdOverYard,
  lookFromDrag,
  moveFromKeys,
  orbitFromDrag,
  panFromDrag,
  walkOnGround,
  invertedWheelDelta,
  yardSight,
  zoomFromWheel,
  zoomToward,
} from "../src/fly-camera.ts";

/**
 * Dragging the mouse turns the view. Pitch stops short of flipping the camera over.
 */
test("dragging the mouse turns the view, and the view does not flip", () => {
  const camera = new PerspectiveCamera();
  const turned = lookFromDrag(BUILDER_START, 80, 0);
  applyFly(camera, turned);
  const dir = new Vector3();
  camera.getWorldDirection(dir);
  assert.ok(dir.x > 0.05, "drag right looks right");
  assert.ok(dir.z < 0, "still looking toward the cabin");

  // A huge drag still clamps pitch, so the view cannot roll past straight up or down.
  const up = lookFromDrag(BUILDER_START, 0, -5000);
  assert.ok(up.pitch > 0.5);
  assert.ok(up.pitch < 1.2);
  const down = lookFromDrag(BUILDER_START, 0, 5000);
  assert.ok(down.pitch < -0.5);
  assert.ok(down.pitch > -1.2);
});

/**
 * WASD walks on the ground without changing height, and the wheel moves along the view.
 */
test("WASD walks on the ground and the wheel moves along the view", () => {
  const ahead = moveFromKeys(BUILDER_START, { forward: true, back: false, left: false, right: false }, 2);
  assert.ok(ahead.z < BUILDER_START.z - 1);
  assert.equal(ahead.y, BUILDER_START.y);
  assert.ok(Math.abs(ahead.x - BUILDER_START.x) < 0.001);

  const back = moveFromKeys(BUILDER_START, { forward: false, back: true, left: false, right: false }, 2);
  assert.ok(back.z > BUILDER_START.z + 1);

  const right = moveFromKeys(BUILDER_START, { forward: false, back: false, left: false, right: true }, 2);
  assert.ok(right.x > BUILDER_START.x + 1);
  assert.equal(right.z, BUILDER_START.z);

  const left = moveFromKeys(BUILDER_START, { forward: false, back: false, left: true, right: false }, 2);
  assert.ok(left.x < BUILDER_START.x - 1);

  const zoomIn = zoomFromWheel(BUILDER_START, -120);
  assert.ok(zoomIn.z < BUILDER_START.z);
  const zoomOut = zoomFromWheel(BUILDER_START, 120);
  assert.ok(zoomOut.z > BUILDER_START.z);
});

/**
 * The builder wheel is inverted, so wheel down comes closer, and orbit, pan, and look stay off the wheel handler.
 */
test("the builder wheel is inverted and the other camera controls stay", () => {
  assert.equal(invertedWheelDelta(120), -120);
  assert.equal(invertedWheelDelta(-80), 80);
  assert.equal(invertedWheelDelta(0), 0);
  const aim = { x: 3, y: 0, z: 2 };
  const down = zoomToward(BUILDER_START, invertedWheelDelta(120), aim);
  const up = zoomToward(BUILDER_START, invertedWheelDelta(-120), aim);
  const far = Math.hypot(BUILDER_START.x - aim.x, BUILDER_START.y - aim.y, BUILDER_START.z - aim.z);
  const nearer = Math.hypot(down.x - aim.x, down.y - aim.y, down.z - aim.z);
  const farther = Math.hypot(up.x - aim.x, up.y - aim.y, up.z - aim.z);
  assert.ok(nearer < far - 0.4);
  assert.ok(farther > far + 0.4);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const wheel = scene.slice(scene.indexOf('addEventListener("wheel"'), scene.indexOf("const clock"));
  assert.match(wheel, /invertedWheelDelta\(event\.deltaY\)/);
  assert.doesNotMatch(wheel, /orbitFromDrag|panFromDrag|lookFromDrag/);
  assert.match(page, /Wheel down comes closer/);
});

/**
 * Right-drag orbits around the yard focus, dragging slides the view, and the wheel zooms toward a point.
 */
test("right-drag orbits around the yard and dragging slides it", () => {
  const before = focusPoint(BUILDER_START);
  const turned = orbitFromDrag(BUILDER_START, 80, 0);
  const after = focusPoint(turned);
  // Orbit keeps the look point nearly still while the camera swings.
  assert.ok(Math.abs(after.x - before.x) < 0.2);
  assert.ok(Math.abs(after.z - before.z) < 0.2);
  const camera = new PerspectiveCamera();
  applyFly(camera, turned);
  const dir = new Vector3();
  camera.getWorldDirection(dir);
  assert.ok(dir.x > 0.05, "drag right looks right");
  const slid = panFromDrag(BUILDER_START, 50, 0);
  assert.equal(slid.yaw, BUILDER_START.yaw);
  assert.ok(Math.abs(slid.x - BUILDER_START.x) > 0.05);
  const aim = { x: 3, y: 0, z: 2 };
  const closer = zoomToward(BUILDER_START, -120, aim);
  const far = Math.hypot(BUILDER_START.x - aim.x, BUILDER_START.y - aim.y, BUILDER_START.z - aim.z);
  const near = Math.hypot(closer.x - aim.x, closer.y - aim.y, closer.z - aim.z);
  assert.ok(near < far - 0.4);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(scene, /orbitFromDrag/);
  assert.match(scene, /panFromDrag/);
  assert.match(scene, /zoomToward/);
  assert.match(scene, /button === 2 \? "orbit" : "pan"/);
});

/**
 * Free fly follows the view, a walk sits a standing height above the ground, and focus looks at a piece.
 */
test("free fly follows the view, a walk sits on the ground, and focus looks at a piece", () => {
  const flown = flyFromKeys(
    BUILDER_START,
    { forward: true, back: false, left: false, right: false, up: true },
    2,
  );
  assert.ok(flown.z < BUILDER_START.z - 0.5);
  assert.ok(flown.y > BUILDER_START.y);
  const sunk = flyFromKeys(
    { ...BUILDER_START, y: 0.5 },
    { forward: false, back: false, left: false, right: false, down: true },
    5,
  );
  assert.ok(sunk.y < 0, "fly can drop below the old floor");
  // Walk height is the ground plus a standing eye height, even when the ground is dug down.
  const low = walkOnGround(
    BUILDER_START,
    { forward: false, back: false, left: false, right: false },
    0,
    -20,
  );
  assert.ok(Math.abs(low.y - (-20 + 1.65)) < 0.01);
  const walked = walkOnGround(
    { ...BUILDER_START, y: 8 },
    { forward: true, back: false, left: false, right: false },
    1,
    1,
  );
  assert.ok(Math.abs(walked.y - 2.65) < 0.01);
  assert.ok(walked.z < BUILDER_START.z);
  const target = { x: 2, y: 0, z: -4 };
  const focused = focusOnTarget(BUILDER_START, target);
  const camera = new PerspectiveCamera();
  applyFly(camera, focused);
  const dir = new Vector3();
  camera.getWorldDirection(dir);
  const toward = new Vector3(target.x - focused.x, target.y - focused.y, target.z - focused.z).normalize();
  assert.ok(dir.dot(toward) > 0.98);
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(page, /id="builder-keys"/);
  assert.match(page, /id="builder-walk"/);
  assert.match(scene, /flyFromKeys/);
  assert.match(scene, /walkOnGround/);
  assert.match(scene, /focusOnTarget/);
});

/**
 * The camera far plane, fly bounds, and grid follow the wider yard. A start pose already over the yard stays put.
 */
test("the camera, fly bounds, and grid follow the wider yard", () => {
  const span = TERRAIN_N * TERRAIN_STEP;
  const sight = yardSight(span);
  assert.equal(sight.near, span);
  assert.ok(sight.far >= span * 4);
  assert.ok(sight.cameraFar > sight.far);
  const margin = 8;
  const outside = holdOverYard({ ...BUILDER_START, x: 400, z: -400 });
  assert.ok(outside.x <= TERRAIN_X0 + span + margin);
  assert.ok(outside.z >= TERRAIN_Z0 - margin);
  const home = holdOverYard(BUILDER_START);
  assert.equal(home.x, BUILDER_START.x);
  assert.equal(home.z, BUILDER_START.z);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(scene, /yardSight/);
  assert.match(scene, /holdOverYard/);
  assert.match(scene, /snapGridLines\(TERRAIN_N \* TERRAIN_STEP\)/);
});

/**
 * The builder starts outside the front door, further back than the step, looking in.
 */
test("the builder starts outside the front door looking in", () => {
  assert.ok(Math.abs(BUILDER_START.x - frontStand.x) < 1e-6);
  assert.ok(BUILDER_START.z > frontStand.z + 1, "the builder opens further back than the step");
  assert.ok(BUILDER_START.y > 1);
  const camera = new PerspectiveCamera();
  applyFly(camera, BUILDER_START);
  const dir = new Vector3();
  camera.getWorldDirection(dir);
  assert.ok(dir.z < -0.9);
  assert.ok(Math.abs(dir.x) < 0.05);
});

/**
 * Looking at a selection eases in and takes the short turn, and the scene blends the look instead of jumping.
 */
test("looking at a selection eases in and takes the short turn", async () => {
  const fly = await import("../src/fly-camera.ts");
  assert.equal(typeof fly.blendFly, "function");
  const from = { x: 0, y: 2, z: 0, yaw: 3, pitch: 0 };
  const to = { x: 8, y: 6, z: -4, yaw: -3, pitch: -0.4 };
  const start = fly.blendFly(from, to, 0);
  assert.equal(start.x, from.x);
  assert.equal(start.y, from.y);
  assert.equal(start.yaw, from.yaw);
  const end = fly.blendFly(from, to, 1);
  assert.equal(end.x, to.x);
  assert.equal(end.y, to.y);
  assert.equal(end.z, to.z);
  assert.equal(end.pitch, to.pitch);
  // Yaw may wrap; the end heading still matches the target within a full turn.
  let yawGap = end.yaw - to.yaw;
  while (yawGap > Math.PI) {
    yawGap -= Math.PI * 2;
  }
  while (yawGap < -Math.PI) {
    yawGap += Math.PI * 2;
  }
  assert.ok(Math.abs(yawGap) < 1e-9);
  const early = fly.blendFly(from, to, 0.25);
  assert.ok(early.x > from.x);
  assert.ok(early.x < 2, "the first quarter eases in");
  const mid = fly.blendFly(from, to, 0.5);
  assert.ok(Math.abs(mid.yaw) > 2, "the turn takes the short way");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const focus = scene.slice(scene.indexOf("function focusSelected"), scene.indexOf("const raycaster"));
  assert.match(focus, /beginLook\(focusOnTarget/);
  assert.doesNotMatch(focus, /setView\(focusOnTarget/);
  const frame = scene.slice(scene.indexOf("function frame("), scene.indexOf("renderer.render"));
  assert.match(frame, /blendFly/);
});
