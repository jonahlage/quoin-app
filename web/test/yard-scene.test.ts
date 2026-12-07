import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Group, Scene } from "three";
import { placePiece } from "../src/builder-place.ts";
import { applyBrush, blankTerrain, terrainEdited } from "../src/terrain.ts";
import { decodeLayout } from "../src/yard-layout.ts";
import { addSavedPieces, savedGround, showBuiltCabin } from "../src/yard-scene.ts";

test("today's saved layout is empty, so the built cabin is unchanged", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const raw = JSON.parse(readFileSync(new URL("../layouts/yard.json", import.meta.url), "utf8")) as unknown;
  const decoded = decodeLayout(raw);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.deepEqual(decoded.pieces, []);
  }
  assert.match(hall, /buildOutside\(scene\)/);
  assert.match(hall, /attachSavedYard\(scene\)/);
});

test("a yard with no cabin hides the built cabin and still has flat ground", () => {
  const scene = new Scene();
  const cabin = new Group();
  cabin.name = "built-cabin";
  scene.add(cabin);
  showBuiltCabin(scene, false);
  assert.equal(cabin.visible, false);
  showBuiltCabin(scene, true);
  assert.equal(cabin.visible, true);
  const flat = savedGround({ terrain: null, cabin: false });
  assert.ok(flat);
  assert.equal(terrainEdited(flat), false);
  assert.equal(savedGround({ terrain: null, cabin: true }), null);
  const shaped = applyBrush(blankTerrain(), "dirt", 0, 0, 1.2);
  assert.equal(savedGround({ terrain: shaped, cabin: false }), shaped);
  const outside = readFileSync(new URL("../src/outside.ts", import.meta.url), "utf8");
  const sceneFile = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const yard = readFileSync(new URL("../src/yard-scene.ts", import.meta.url), "utf8");
  assert.match(outside, /name = "built-cabin"/);
  assert.match(sceneFile, /blankYard/);
  assert.match(sceneFile, /showBuiltCabin/);
  assert.match(sceneFile, /clearMatching/);
  assert.match(yard, /showBuiltCabin/);
  assert.match(yard, /savedGround/);
});

test("a saved door leaf is marked so the cabin can swing it", () => {
  const scene = new Scene();
  const placed = {
    type: "town-door" as const,
    position: [1, 0.2, 2] as [number, number, number],
    rotation: [0, 0.4, 0] as [number, number, number],
    scale: [1, 1, 1] as [number, number, number],
  };
  const root = addSavedPieces(scene, [placed, { ...placed, type: "log", position: [3, 0, 3] }]);
  const door = root.children[0];
  const log = root.children[1];
  assert.equal(door?.userData.kind, "door");
  assert.equal(door?.userData.swing, true);
  assert.equal(door?.userData.baseYaw, 0.4);
  assert.equal(log?.userData.swing, undefined);
});

test("a saved table is marked so the writing desk can stand in for it", () => {
  const scene = new Scene();
  const placed = placePiece("table", { x: 1.5, z: -0.4 });
  const root = addSavedPieces(scene, [placed, { ...placed, type: "log", position: [3, 0, 3] }]);
  assert.equal(root.children[0]?.userData.shellTable, true);
  assert.equal(root.children[1]?.userData.shellTable, undefined);
});

test("a saved piece is added on top of the cabin", () => {
  const scene = new Scene();
  const placed = placePiece("rock", { x: 1.2, z: -0.2 });
  const root = addSavedPieces(scene, [placed]);
  assert.equal(root.parent, scene);
  assert.equal(root.children.length, 1);
  assert.equal(root.children[0].position.x, placed.position[0]);
  assert.equal(root.children[0].position.z, placed.position[2]);
});
