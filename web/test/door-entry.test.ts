import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  canCross,
  DOOR_VIEW_REACH,
  doorApproach,
  doorLeafYaw,
  doorView,
  fallbackFrontDoor,
  glassLeafYaw,
  entryShows,
  findPlacedDoor,
  hingePlacement,
  placedHingeYaw,
  isSwingingDoor,
} from "../src/door-entry.ts";
import { FRONT_DOOR_X, frontStand, placedPoint, ROOM } from "../src/hall-frame.ts";
import { decodeLayout } from "../src/yard-layout.ts";

const door = {
  type: "town-door",
  position: [2, 0.5, -4] as [number, number, number],
  rotation: [0, 0, 0] as [number, number, number],
  scale: [1, 1, 1] as [number, number, number],
};

/**
 * Named door leaves swing; door walls, logs, and glass doors do not.
 */
test("the cabin door wall swings, and other door walls do not", () => {
  assert.equal(isSwingingDoor("town-door"), true);
  assert.equal(isSwingingDoor("village-door"), true);
  assert.equal(isSwingingDoor("saltwind-door"), true);
  assert.equal(isSwingingDoor("elleta-door"), true);
  assert.equal(isSwingingDoor("village-door-wall"), false);
  assert.equal(isSwingingDoor("elleta-door-wall"), false);
  assert.equal(isSwingingDoor("twelf-door"), true);
  assert.equal(isSwingingDoor("log"), false);
  assert.equal(isSwingingDoor("glass-doors"), false);
});

/**
 * When the cabin door is the only swinging door, that door is the entrance.
 */
test("the cabin door wall is the entrance when it is the only door", () => {
  const cabin = { ...door, type: "twelf-door", position: [4, 0, 8] as [number, number, number] };
  const wall = { ...door, type: "twelf-wall" };
  assert.equal(findPlacedDoor([wall, cabin]), cabin);
});

/**
 * The first swinging door in the layout is the one that opens, and a layout with none returns null.
 */
test("the first swinging door in the layout is the one that opens", () => {
  const rock = { ...door, type: "rock", position: [0, 0, 0] as [number, number, number] };
  const wall = { ...door, type: "village-door-wall", position: [1, 0, 1] as [number, number, number] };
  const found = findPlacedDoor([rock, wall, door]);
  assert.equal(found, door);
  assert.equal(findPlacedDoor([rock, wall]), null);
});

/**
 * The glass entrance opens both leaves, left one way and right the other.
 */
test("the glass entrance opens both leaves", () => {
  assert.deepEqual(glassLeafYaw(0), { left: 0, right: 0 });
  assert.deepEqual(glassLeafYaw(1), { left: 1.5, right: -1.5 });
});

/**
 * The door stand uses the same floor yaw as the hall, and the look point is the door itself.
 */
test("the door stand uses the same floor yaw as the hall", () => {
  const yaw = 0.7;
  const approach = doorApproach(door.position, yaw, 2.2);
  const stand = placedPoint({ x: door.position[0], z: door.position[2] }, yaw, { x: 0, z: -2.2 });
  assert.deepEqual(approach.stand, stand);
  assert.deepEqual(approach.look, { x: door.position[0], z: door.position[2] });
});

/**
 * The login camera sits well back from the front door, with at least twelve metres of reach.
 */
test("the login camera leaves room around the front door", () => {
  const fallback = doorView(fallbackFrontDoor.position, fallbackFrontDoor.yaw);
  assert.ok(fallback.stand.z > frontStand.z + 4, "the entrance has room in front of the steps");
  assert.ok(DOOR_VIEW_REACH >= 12);
});

/**
 * Arrival stands in front of a placed camp door, falls back to the built-in door, and the hall and builder both use that view.
 */
test("the arrival stands in front of the camp door, and falls back to the built-in door", () => {
  assert.equal(isSwingingDoor("elleta-door"), true);
  const camp = {
    type: "elleta-door",
    position: [1, 0, 2] as [number, number, number],
    rotation: [0, 0, 0] as [number, number, number],
    scale: [1, 1, 1] as [number, number, number],
  };
  assert.equal(findPlacedDoor([camp])?.type, "elleta-door");
  const placed = doorView(camp.position, camp.rotation[1]);
  assert.equal(placed.look.x, 1);
  assert.equal(placed.look.z, 2);
  assert.equal(placed.stand.x, 1);
  assert.equal(placed.stand.z, 2 - DOOR_VIEW_REACH);
  const fallback = doorView(fallbackFrontDoor.position, fallbackFrontDoor.yaw);
  assert.ok(Math.abs(fallback.stand.x - FRONT_DOOR_X) < 1e-9);
  assert.equal(fallback.look.z, ROOM.front);
  assert.ok(fallback.stand.z > frontStand.z + 1, "the login stand is pulled back from the steps");
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const introduced = hall.indexOf("if (!introduced)");
  const arrival = hall.slice(introduced, hall.indexOf("dataset.arrival = \"buttons\"", introduced));
  assert.match(arrival, /doorView\(/);
  assert.doesNotMatch(arrival, /windowStand/);
  const builder = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const at = builder.indexOf("load(next, keepHistory");
  const opening = builder.slice(at, at + 900);
  assert.match(opening, /findPlacedDoor\(next\)/);
  assert.match(opening, /doorStartState\(/);
});

/**
 * The stand is in front of the door, and the leaf swing matches the built-in door and clamps past the ends.
 */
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

/**
 * The camp door hinge sits on the right edge, still swings outward, and a NaN hinge stays at the origin.
 */
test("the camp door hinge sits on the right edge and still swings outward", () => {
  const place = hingePlacement(0.4);
  assert.equal(place.hinge, 0.4);
  // Mesh offset cancels the hinge so the leaf stays where it was drawn.
  assert.equal(place.hinge + place.mesh, 0);
  assert.equal(placedHingeYaw(0), 0);
  assert.equal(placedHingeYaw(1), -1.5);
  assert.deepEqual(hingePlacement(Number.NaN), { hinge: 0, mesh: 0 });
  const yard = readFileSync(new URL("../src/yard-scene.ts", import.meta.url), "utf8");
  assert.match(yard, /hingePlacement\(box\.max\.x\)/);
  assert.doesNotMatch(yard, /hingePlacement\(box\.min\.x\)/);
});

/**
 * The shell and the room are never both shown, and the traveler may cross only when the light is fully up.
 */
test("the shell and the room are never on together, and the room waits for the light", () => {
  assert.deepEqual(entryShows(false), { shell: true, room: false });
  assert.deepEqual(entryShows(true), { shell: false, room: true });
  assert.equal(entryShows(false).shell && entryShows(false).room, false);
  assert.equal(entryShows(true).shell && entryShows(true).room, false);
  assert.equal(canCross(0.99), false);
  assert.equal(canCross(1), true);
});

/**
 * The cabin covers the view, then swings a placed door into the handmade room, and the light is full before the swing.
 */
test("the cabin covers the view, then swings a placed door into the handmade room", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const yard = readFileSync(new URL("../src/yard-scene.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(hall, /findPlacedDoor/);
  assert.match(hall, /handmade-room/);
  assert.match(hall, /placedHingeYaw/);
  assert.match(hall, /canCross/);
  assert.match(hall, /entryShows/);
  assert.match(yard, /hingePlacement/);
  assert.match(yard, /isSwingingDoor/);
  assert.match(page, /id="entry-light"/);
  assert.match(css, /#entry-light/);
  const entry = hall.slice(hall.indexOf("async function playDoorEntry"), hall.indexOf("async function goGate"));
  assert.match(entry, /frontDoorOpen = 0/);
  assert.match(entry, /hooks\.onDoorShut\(\)/);
  const placed = hall.slice(hall.indexOf("async function playPlacedEntry"), hall.indexOf("async function swingFrontDoor"));
  const cover = placed.indexOf("fadeEntryLight(1)");
  const swing = placed.indexOf("swingFrontDoor(true)");
  assert.ok(cover >= 0 && swing > cover, "the light is full before the placed door swings");
});

/**
 * After the flash, the placed door sets the doorway while the light still hides the room, then walks in.
 */
test("after the flash, the placed door walks in to the interior stand", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const placed = hall.slice(hall.indexOf("async function playPlacedEntry"), hall.indexOf("async function swingFrontDoor"));
  assert.doesNotMatch(placed, /stance\.position\.set\(restPoint/);
  const reveal = placed.indexOf("fadeEntryLight(0)");
  const doorway = placed.indexOf("frontThreshold");
  const walkIn = placed.indexOf("beginWalk(restPoint.x, restPoint.z, standLook.x, standLook.z)");
  assert.ok(doorway >= 0 && doorway < reveal, "the doorway is set while the light still hides the room");
  assert.ok(reveal >= 0 && walkIn > reveal, "the walk in starts after the light fades");
});

/**
 * The saved yard has no swinging door, so the built-in cabin door remains the entrance.
 */
test("the saved yard has no swinging door, so the old door remains", () => {
  const raw = JSON.parse(readFileSync(new URL("../layouts/yard.json", import.meta.url), "utf8")) as unknown;
  const decoded = decodeLayout(raw);
  assert.equal(decoded.ok, true);
  if (!decoded.ok) {
    return;
  }
  assert.equal(findPlacedDoor(decoded.pieces), null);
});
