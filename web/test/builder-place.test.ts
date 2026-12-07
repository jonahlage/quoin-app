import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  GRID_METERS,
  groundHit,
  nextSnapMode,
  placeHeight,
  placePiece,
  dragSnapStep,
  snapAxis,
  snapGridLines,
  snapLabel,
  snapStep,
  snapToGrid,
} from "../src/builder-place.ts";
import { TERRAIN_N, TERRAIN_STEP } from "../src/terrain.ts";

test("a click on the ground places that piece there", () => {
  const hit = groundHit({ x: 0, y: 5, z: 0 }, { x: 0.2, y: -1, z: -0.4 });
  assert.deepEqual(hit, { x: 1, z: -2 });
  assert.deepEqual(placePiece("barrel", hit ?? { x: 0, z: 0 }), {
    type: "barrel",
    position: [1, 0, -2],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
});

test("looking up or past the horizon does not place a piece", () => {
  assert.equal(groundHit({ x: 0, y: 1.7, z: 10 }, { x: 0, y: 1, z: 0 }), null);
  assert.equal(groundHit({ x: 0, y: 1.7, z: 10 }, { x: 1, y: 0, z: 0 }), null);
  assert.equal(groundHit({ x: 0, y: -1, z: 0 }, { x: 0, y: -1, z: 0 }), null);
});

test("the builder grid lands on the snap size", () => {
  const span = TERRAIN_N * TERRAIN_STEP;
  const layout = snapGridLines(span);
  assert.equal(layout.size, span);
  assert.equal(layout.divisions, span / GRID_METERS);
  const step = layout.size / layout.divisions;
  assert.equal(step, GRID_METERS);
  for (let i = 0; i <= layout.divisions; i += 1) {
    const line = -layout.size / 2 + i * step;
    const snapped = snapToGrid(line, line);
    assert.ok(Math.abs(snapped.x - line) < 0.001);
    assert.ok(Math.abs(snapped.z - line) < 0.001);
  }
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(scene, /snapGridLines/);
  assert.match(scene, /GridHelper/);
  assert.match(scene, /grid\.visible = false/);
  assert.match(scene, /grid\.raycast = \(\) => \{\}/);
});

test("a piece stacked on a build rests its bottom on that build's top", () => {
  assert.equal(placeHeight(null, -0.2, 0.35), 0.35);
  assert.equal(placeHeight(1.2, 0, 0.35), 1.2);
  assert.equal(placeHeight(1.2, -0.2, 0), 1.4);
  assert.equal(placeHeight(1.2, 0.1, 0), 1.1);
  const stacked = placePiece("barrel", { x: 1.2, z: -2.4 }, placeHeight(1.8, 0, 0), true);
  assert.deepEqual(stacked.position, [1, 1.8, -2.5]);
  const loose = placePiece("barrel", { x: 1.2, z: -2.4 }, placeHeight(1.25, 0, 0), false);
  assert.deepEqual(loose.position, [1.2, 1.25, -2.4]);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const place = scene.slice(scene.indexOf("function tryPlace"), scene.indexOf("function paintPieceGlow"));
  assert.match(place, /placeHeight/);
  assert.match(place, /supportUnderPointer/);
});

test("a picked tile hides the move arrows so the next click can land on a build", () => {
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const sync = scene.slice(scene.indexOf("function syncGizmo"), scene.indexOf("function commitGizmo"));
  assert.match(sync, /armed/);
  const end = scene.slice(scene.indexOf("const endDrag"), scene.indexOf("canvas.addEventListener(\"pointerup\""));
  assert.match(end, /clearPick\(\);\s*syncGizmo\(\)/);
});

test("T cycles snap from the full grid to half, quarter, and off", () => {
  assert.equal(nextSnapMode("full"), "half");
  assert.equal(nextSnapMode("half"), "quarter");
  assert.equal(nextSnapMode("quarter"), "off");
  assert.equal(nextSnapMode("off"), "full");
  assert.equal(snapStep("full"), GRID_METERS);
  assert.equal(snapStep("half"), GRID_METERS / 2);
  assert.equal(snapStep("quarter"), GRID_METERS / 4);
  assert.equal(snapStep("off"), null);
  assert.equal(snapLabel("full"), "Snap 0.5 m");
  assert.equal(snapLabel("half"), "Snap 0.25 m");
  assert.equal(snapLabel("quarter"), "Snap 0.125 m");
  assert.equal(snapLabel("off"), "Snap off");
  assert.equal(snapAxis(1.2, 0.25), 1.25);
  assert.equal(snapAxis(-2.4, 0.25), -2.5);
  assert.equal(snapAxis(0.13, null), 0.13);
  assert.deepEqual(placePiece("barrel", { x: 1.2, z: -2.4 }, 0, true, 0.25).position, [1.25, 0, -2.5]);
  assert.deepEqual(placePiece("barrel", { x: 0.13, z: -0.07 }, 1.37, false).position, [0.13, 1.37, -0.07]);
  const keys = readFileSync(new URL("../src/builder-keys.ts", import.meta.url), "utf8");
  assert.match(keys, /Cycle snap: full, half, quarter, off/);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(scene, /KeyT/);
  assert.match(scene, /nextSnapMode/);
  assert.match(scene, /snapLabel/);
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  assert.match(page, /id="builder-snap"/);
});

test("shift ignores snap while an arrow moves, and a free position stays put", () => {
  assert.equal(dragSnapStep("half", false), GRID_METERS / 2);
  assert.equal(dragSnapStep("quarter", false), GRID_METERS / 4);
  assert.equal(dragSnapStep("full", false), GRID_METERS);
  assert.equal(dragSnapStep("off", false), null);
  assert.equal(dragSnapStep("full", true), null);
  assert.equal(dragSnapStep("quarter", true), null);
  assert.equal(snapAxis(0.13, dragSnapStep("full", true)), 0.13);
  assert.equal(snapAxis(1.2, dragSnapStep("half", false)), 1.25);
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const commit = scene.slice(scene.indexOf("function commitGizmo"), scene.indexOf("function markDirty"));
  assert.match(commit, /dragSnapStep/);
  const keys = scene.slice(scene.indexOf("window.addEventListener(\"keydown\""), scene.indexOf("window.addEventListener(\"keyup\""));
  assert.match(keys, /ShiftLeft/);
  const listed = readFileSync(new URL("../src/builder-keys.ts", import.meta.url), "utf8");
  assert.match(listed, /Drag a move arrow freely/);
});

test("only a known piece can be placed", () => {
  assert.throws(() => placePiece("dragon", { x: 0, z: 0 }), /piece/i);
});
