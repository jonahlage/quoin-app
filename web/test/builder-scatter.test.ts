import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { duplicatePieces, toggleSelection } from "../src/builder-edit.ts";
import { farEnough, scatterArmLine, scatterSample } from "../src/builder-scatter.ts";
import type { PlacedPiece } from "../src/builder-place.ts";

const log: PlacedPiece = {
  type: "log",
  position: [1, 0, -2],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
};

/**
 * Shift-click adds or drops one piece from the selection, and duplicate steps each copy aside without moving the original.
 */
test("shift-click toggles a piece and duplicate steps it aside", () => {
  assert.deepEqual(toggleSelection([0], 1), [0, 1]);
  assert.deepEqual(toggleSelection([0, 1], 0), [1]);
  const rock: PlacedPiece = { ...log, type: "rock", position: [2, 0, 2] };
  const copies = duplicatePieces([log, rock], [0, 1], 0.5);
  assert.deepEqual(
    copies.map((piece) => piece.type),
    ["log", "rock"],
  );
  assert.equal(copies[0]?.position[0], 1.5);
  assert.equal(copies[1]?.position[0], 2.5);
  assert.deepEqual(log.position, [1, 0, -2]);
});

/**
 * Arming scatter says whether it is ready, and the builder page posts that line.
 */
test("arming scatter says whether it is ready", () => {
  assert.equal(scatterArmLine(true), "Scatter is ready.");
  assert.equal(scatterArmLine(false), "Scatter is off.");
  const page = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  assert.match(page, /scatterArmLine\(/);
});

/**
 * A scatter dab is repeatable for the same seed, stays near the brush, varies scale and yaw, and skips crowded ground.
 */
test("a scatter dab stays near the brush, varies, and skips crowded ground", () => {
  const first = scatterSample(3, 1, 2, 2);
  assert.deepEqual(scatterSample(3, 1, 2, 2), first);
  assert.ok(Math.hypot(first.x - 1, first.z - 2) <= 0.7);
  assert.ok(first.scale >= 0.75 && first.scale <= 1.35);
  assert.ok(first.yaw >= 0 && first.yaw < Math.PI * 2);
  assert.notDeepEqual(scatterSample(4, 1, 2, 2), first);
  assert.equal(farEnough(0, 0, [{ x: 0.2, z: 0 }], 1), false);
  assert.equal(farEnough(0, 0, [{ x: 3, z: 0 }], 1), true);
});

/**
 * The builder page can select several pieces, copy them, and scatter.
 */
test("the builder can select several pieces, copy them, and scatter", () => {
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(page, /id="builder-scatter"/);
  assert.match(page, /Shift-click/);
  assert.match(page, /Ctrl\+D/);
  assert.match(scene, /toggleSelection/);
  assert.match(scene, /duplicatePieces/);
  assert.match(scene, /scatterSample/);
  assert.match(scene, /shiftKey/);
  assert.match(scene, /KeyD/);
});
