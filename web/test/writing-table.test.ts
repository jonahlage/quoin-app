import assert from "node:assert/strict";
import { test } from "node:test";
import { tableLook, tableStand } from "../src/hall-frame.ts";
import { findPlacedTable, framePoint, writingFrame, type PlacedTable } from "../src/writing-table.ts";

const log: PlacedTable = {
  type: "log",
  position: [0, 0, 0],
  rotation: [0, 0, 0],
};

test("no placed table keeps today's writing desk", () => {
  assert.equal(findPlacedTable([log]), null);
  const frame = writingFrame(null);
  assert.deepEqual(frame, { x: 0, y: 0, z: 0, yaw: 0 });
  const stand = framePoint(frame, { x: tableStand.x, y: tableStand.y, z: tableStand.z });
  const look = framePoint(frame, { x: tableLook.x, y: 0, z: tableLook.z });
  assert.deepEqual(stand, { x: tableStand.x, y: tableStand.y, z: tableStand.z });
  assert.deepEqual(look, { x: tableLook.x, y: 0, z: tableLook.z });
});

test("a placed table moves and turns the writing point", () => {
  const table: PlacedTable = {
    type: "table",
    position: [3, 0.5, -1],
    rotation: [0.2, Math.PI / 2, 0],
  };
  const found = findPlacedTable([log, table, { ...table, position: [9, 0, 9] }]);
  assert.equal(found, table);
  const frame = writingFrame(table);
  assert.deepEqual(frame, { x: 3, y: 0.5, z: -1, yaw: Math.PI / 2 });
  const spot = framePoint(frame, { x: 0, y: 0.77, z: 1.38 });
  assert.ok(Math.abs(spot.x - (3 + 1.38)) < 1e-9);
  assert.ok(Math.abs(spot.y - 1.27) < 1e-9);
  assert.ok(Math.abs(spot.z - -1) < 1e-9);
});
