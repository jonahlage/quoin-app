import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Group, Scene } from "three";
import { placePiece } from "../src/builder-place.ts";
import { applyBrush, blankTerrain, terrainEdited } from "../src/terrain.ts";
import { decodeLayout } from "../src/yard-layout.ts";
import { PerspectiveCamera, Vector3 } from "three";
import { patioWalk, yawToFace } from "../src/hall-frame.ts";
import {
  addSavedPieces,
  aimNightMoon,
  keepNightSky,
  savedGround,
  showBuiltCabin,
  showPatioMoon,
} from "../src/yard-scene.ts";

/**
 * Today's saved layout is empty, so the hall still builds the cabin and then attaches the saved yard.
 */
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

/**
 * A yard with no cabin hides the built cabin and still has flat ground. A showing cabin with no terrain leaves the old ground.
 */
test("a yard with no cabin hides the built cabin and still has flat ground", () => {
  const scene = new Scene();
  const cabin = new Group();
  cabin.name = "built-cabin";
  scene.add(cabin);
  showBuiltCabin(scene, false);
  assert.equal(cabin.visible, false);
  showBuiltCabin(scene, true);
  assert.equal(cabin.visible, true);
  // Hiding the cabin with no saved terrain still needs a flat ground mesh.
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

/**
 * Hiding the built cabin leaves the night sky on the scene, still visible through every parent.
 */
test("hiding the built cabin leaves the night sky on the scene", () => {
  const scene = new Scene();
  const cabin = new Group();
  cabin.name = "built-cabin";
  const sky = new Group();
  sky.name = "night-sky";
  // The sky starts under the cabin, so hiding the cabin would hide the sky unless it is moved.
  cabin.add(sky);
  scene.add(cabin);
  showBuiltCabin(scene, false);
  keepNightSky(scene);
  assert.equal(sky.parent, scene);
  let visible = true;
  let node = sky.parent;
  if (!sky.visible) {
    visible = false;
  }
  while (node) {
    if (!node.visible) {
      visible = false;
    }
    node = node.parent;
  }
  assert.equal(visible, true);
  const outside = readFileSync(new URL("../src/outside.ts", import.meta.url), "utf8");
  const yard = readFileSync(new URL("../src/yard-scene.ts", import.meta.url), "utf8");
  assert.match(outside, /name = "night-sky"/);
  assert.match(outside, /name = "night-moon"/);
  assert.match(yard, /keepNightSky/);
  assert.match(yard, /aimNightMoon/);
});

/**
 * A placed door puts the moon over that entrance, and the halo stays with the moon.
 */
test("a placed door puts the moon over that entrance", () => {
  const scene = new Scene();
  const sky = new Group();
  sky.name = "night-sky";
  const moon = new Group();
  moon.name = "night-moon";
  moon.position.set(2.4, 13.2, -6);
  const halo = new Group();
  halo.name = "night-moon-halo";
  halo.position.set(2.4, 13.2, -6);
  sky.add(moon);
  sky.add(halo);
  scene.add(sky);
  aimNightMoon(scene, { position: [-9.022, 0.011, -1], rotation: [0, Math.PI, 0] });
  assert.ok(Math.abs(moon.position.x - (-6.622)) < 0.001);
  assert.equal(moon.position.y, 13.2);
  assert.ok(Math.abs(moon.position.z - (-11.3)) < 0.001);
  assert.equal(halo.position.x, moon.position.x);
  assert.equal(halo.position.z, moon.position.z);
});

/**
 * The patio view puts the moon in that sky. Aiming at the placed door again returns the start moon.
 */
test("the patio view puts the moon in that sky, and the start moon can return", () => {
  const scene = new Scene();
  const sky = new Group();
  sky.name = "night-sky";
  const moon = new Group();
  moon.name = "night-moon";
  moon.position.set(2.4, 13.2, -6);
  const halo = new Group();
  halo.name = "night-moon-halo";
  halo.position.set(2.4, 13.2, -6);
  sky.add(moon);
  sky.add(halo);
  scene.add(sky);

  const door = { position: [-9.022, 0.011, -1] as [number, number, number], rotation: [0, Math.PI, 0] as [number, number, number] };
  aimNightMoon(scene, door);
  showPatioMoon(scene);

  // Stand on the patio walk and look the way that stance looks, so the moon is in the frame.
  const exit = patioWalk();
  const camera = new PerspectiveCamera(66, 1280 / 720, 0.08, 360);
  camera.position.set(exit.stand.x, 1.64, exit.stand.z);
  camera.rotation.order = "YXZ";
  camera.rotation.y = yawToFace(exit.stand, exit.look);
  camera.rotation.x = -0.07;
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const patioNdc = new Vector3(moon.position.x, moon.position.y, moon.position.z).project(camera);
  assert.ok(patioNdc.z < 1 && patioNdc.z > -1);
  assert.ok(Math.abs(patioNdc.x) < 0.7);
  assert.ok(Math.abs(patioNdc.y) < 0.7);
  assert.equal(halo.position.x, moon.position.x);
  assert.equal(halo.position.z, moon.position.z);

  aimNightMoon(scene, door);
  assert.ok(Math.abs(moon.position.x - (-6.622)) < 0.001);
  assert.ok(Math.abs(moon.position.z - (-11.3)) < 0.001);

  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  assert.match(hall, /showPatioMoon\(scene\)/);
  assert.match(hall, /aimNightMoon\(scene, placedDoor\)/);
});

/**
 * A saved door leaf is marked so the cabin can swing it. A log is not marked as a door.
 */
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

/**
 * A saved table is marked so the writing desk can stand in for it. A log is not marked as that table.
 */
test("a saved table is marked so the writing desk can stand in for it", () => {
  const scene = new Scene();
  const placed = placePiece("table", { x: 1.5, z: -0.4 });
  const root = addSavedPieces(scene, [placed, { ...placed, type: "log", position: [3, 0, 3] }]);
  assert.equal(root.children[0]?.userData.shellTable, true);
  assert.equal(root.children[1]?.userData.shellTable, undefined);
});

/**
 * A saved piece is added on top of the cabin, at the position the layout stored.
 */
test("a saved piece is added on top of the cabin", () => {
  const scene = new Scene();
  const placed = placePiece("rock", { x: 1.2, z: -0.2 });
  const root = addSavedPieces(scene, [placed]);
  assert.equal(root.parent, scene);
  assert.equal(root.children.length, 1);
  assert.equal(root.children[0].position.x, placed.position[0]);
  assert.equal(root.children[0].position.z, placed.position[2]);
});
