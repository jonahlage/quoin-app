import assert from "node:assert/strict";
import { test } from "node:test";
import { ROOM, tableLook, tableStand } from "../src/hall-frame.ts";
import { deskFrame, findPlacedTable, framePoint, writingFrame, type PlacedTable } from "../src/writing-table.ts";

const log: PlacedTable = {
  type: "log",
  position: [0, 0, 0],
  rotation: [0, 0, 0],
};

/**
 * With no placed table the writing desk stays at the cabin origin, and stand and look stay where the cabin built them.
 */
test("no placed table keeps today's writing desk", () => {
  assert.equal(findPlacedTable([log]), null);
  const frame = writingFrame(null);
  assert.deepEqual(frame, { x: 0, y: 0, z: 0, yaw: 0 });
  const stand = framePoint(frame, { x: tableStand.x, y: tableStand.y, z: tableStand.z });
  const look = framePoint(frame, { x: tableLook.x, y: 0, z: tableLook.z });
  assert.deepEqual(stand, { x: tableStand.x, y: tableStand.y, z: tableStand.z });
  assert.deepEqual(look, { x: tableLook.x, y: 0, z: tableLook.z });
});

/**
 * The first placed table is the writing desk, and a point on that desk moves and turns with the table.
 */
test("a placed table moves and turns the writing point", () => {
  const table: PlacedTable = {
    type: "table",
    position: [3, 0.5, -1],
    rotation: [0.2, Math.PI / 2, 0],
  };
  // A later table in the list must not replace the first one.
  const found = findPlacedTable([log, table, { ...table, position: [9, 0, 9] }]);
  assert.equal(found, table);
  const frame = writingFrame(table);
  assert.deepEqual(frame, { x: 3, y: 0.5, z: -1, yaw: Math.PI / 2 });
  const spot = framePoint(frame, { x: 0, y: 0.77, z: 1.38 });
  // Yaw of a quarter turn sends local +Z onto world +X.
  assert.ok(Math.abs(spot.x - (3 + 1.38)) < 1e-9);
  assert.ok(Math.abs(spot.y - 1.27) < 1e-9);
  assert.ok(Math.abs(spot.z - -1) < 1e-9);
});

/**
 * A table outside the cabin leaves the writing desk where the cabin built it.
 */
test("a table outside the cabin leaves the writing desk where the cabin built it", () => {
  const yard: PlacedTable = {
    type: "table",
    position: [-9, 0, -6.25],
    rotation: [0, 0, 0],
  };
  const frame = deskFrame([log, yard]);
  assert.deepEqual(frame, { x: 0, y: 0, z: 0, yaw: 0 });
  const stand = framePoint(frame, { x: tableStand.x, y: tableStand.y, z: tableStand.z });
  assert.deepEqual(stand, { x: tableStand.x, y: tableStand.y, z: tableStand.z });
});

/**
 * A table sitting on the cabin wall is treated as outside, so the writing desk stays put.
 */
test("a table on the cabin wall leaves the writing desk where the cabin built it", () => {
  const onWall: PlacedTable = {
    type: "table",
    position: [ROOM.west, 0, 0],
    rotation: [0, 0, 0],
  };
  assert.deepEqual(deskFrame([onWall]), { x: 0, y: 0, z: 0, yaw: 0 });
});

/**
 * A table inside the cabin moves the writing desk to that table's place and yaw.
 */
test("a table inside the cabin moves the writing desk", () => {
  const inside: PlacedTable = {
    type: "table",
    position: [1, 0.4, -1],
    rotation: [0, Math.PI / 2, 0],
  };
  const frame = deskFrame([inside]);
  assert.deepEqual(frame, { x: 1, y: 0.4, z: -1, yaw: Math.PI / 2 });
});
