import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  canCross,
  doorApproach,
  doorLeafYaw,
  glassLeafYaw,
  entryShows,
  findPlacedDoor,
  hingePlacement,
  isSwingingDoor,
} from "../src/door-entry.ts";
import { placedPoint } from "../src/hall-frame.ts";
import { decodeLayout } from "../src/yard-layout.ts";

const door = {
  type: "town-door",
  position: [2, 0.5, -4] as [number, number, number],
  rotation: [0, 0, 0] as [number, number, number],
  scale: [1, 1, 1] as [number, number, number],
};

test("the cabin door wall swings, and other door walls do not", () => {
  assert.equal(isSwingingDoor("town-door"), true);
  assert.equal(isSwingingDoor("village-door"), true);
  assert.equal(isSwingingDoor("saltwind-door"), true);
  assert.equal(isSwingingDoor("elleta-door"), true);
  assert.equal(isSwingingDoor("village-door-wall"), false);
  assert.equal(isSwingingDoor("elleta-door-wall"), false);
  assert.equal(isSwingingDoor("twelf-door"), true);
  assert.equal(isSwingingDoor("log"), false);
});

test("the cabin door wall is the entrance when it is the only door", () => {
  const cabin = { ...door, type: "twelf-door", position: [4, 0, 8] as [number, number, number] };
  const wall = { ...door, type: "twelf-wall" };
  assert.equal(findPlacedDoor([wall, cabin]), cabin);
});

test("the first swinging door in the layout is the one that opens", () => {
  const rock = { ...door, type: "rock", position: [0, 0, 0] as [number, number, number] };
  const wall = { ...door, type: "village-door-wall", position: [1, 0, 1] as [number, number, number] };
  const found = findPlacedDoor([rock, wall, door]);
  assert.equal(found, door);
  assert.equal(findPlacedDoor([rock, wall]), null);
});

test("the glass entrance opens both leaves", () => {
  assert.deepEqual(glassLeafYaw(0), { left: 0, right: 0 });
  assert.deepEqual(glassLeafYaw(1), { left: 1.5, right: -1.5 });
});

test("the door stand uses the same floor yaw as the hall", () => {
  const yaw = 0.7;
  const approach = doorApproach(door.position, yaw, 2.2);
  const stand = placedPoint({ x: door.position[0], z: door.position[2] }, yaw, { x: 0, z: -2.2 });
  assert.deepEqual(approach.stand, stand);
  assert.deepEqual(approach.look, { x: door.position[0], z: door.position[2] });
});

test("the stand is in front of the door, and the swing matches the built-in leaf", () => {
  const approach = doorApproach(door.position, 0, 2);
  assert.equal(approach.look.x, 2);
  assert.equal(approach.look.z, -4);
  assert.equal(approach.stand.x, 2);
  assert.equal(approach.stand.z, -6);
  assert.equal(doorLeafYaw(0), 0);
  assert.equal(doorLeafYaw(1), 1.5);
  assert.equal(doorLeafYaw(2), 1.5);
  assert.equal(doorLeafYaw(-1), 0);
});

test("the hinge sits on the left edge and the mesh stays where it was", () => {
  const place = hingePlacement(-0.4);
  assert.equal(place.hinge, -0.4);
  assert.equal(place.hinge + place.mesh, 0);
  assert.deepEqual(hingePlacement(Number.NaN), { hinge: 0, mesh: 0 });
});

test("the shell and the room are never on together, and the room waits for the light", () => {
  assert.deepEqual(entryShows(false), { shell: true, room: false });
  assert.deepEqual(entryShows(true), { shell: false, room: true });
  assert.equal(entryShows(false).shell && entryShows(false).room, false);
  assert.equal(entryShows(true).shell && entryShows(true).room, false);
  assert.equal(canCross(0.99), false);
  assert.equal(canCross(1), true);
});

test("the cabin swings a placed door, then covers the move into the room", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const yard = readFileSync(new URL("../src/yard-scene.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(hall, /findPlacedDoor/);
  assert.match(hall, /handmade-room/);
  assert.match(hall, /doorLeafYaw/);
  assert.match(hall, /canCross/);
  assert.match(hall, /entryShows/);
  assert.match(yard, /hingePlacement/);
  assert.match(yard, /isSwingingDoor/);
  assert.match(page, /id="entry-light"/);
  assert.match(css, /#entry-light/);
  const entry = hall.slice(hall.indexOf("async function playDoorEntry"), hall.indexOf("async function goGate"));
  assert.match(entry, /frontDoorOpen = 0/);
  assert.match(entry, /hooks\.onDoorShut\(\)/);
});

test("the saved yard has no swinging door, so the old door remains", () => {
  const raw = JSON.parse(readFileSync(new URL("../layouts/yard.json", import.meta.url), "utf8")) as unknown;
  const decoded = decodeLayout(raw);
  assert.equal(decoded.ok, true);
  if (!decoded.ok) {
    return;
  }
  assert.equal(findPlacedDoor(decoded.pieces), null);
});
