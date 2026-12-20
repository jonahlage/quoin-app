import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { movePiece, removePiece, turnPiece } from "../src/builder-edit.ts";
import { isPieceId } from "../src/builder-pieces.ts";
import { placeAutoLanterns } from "../src/auto-lanterns.ts";
import { decodeLayout, encodeLayout } from "../src/yard-layout.ts";
import { readYardLayout, writeYardLayout } from "../dev/yard-file.ts";

/**
 * A moved trail lantern and a deleted village lantern stay that way after save, reload, and a second auto-place.
 */
test("a selected auto-placed lantern keeps a move and a delete after reload", () => {
  // A yard that has not kept lanterns yet receives the trail and village pieces.
  const started = placeAutoLanterns({ pieces: [], lanterns: false });
  assert.equal(started.lanterns, true);
  const trail = started.pieces.findIndex((piece) => piece.type === "elleta-lantern");
  const village = started.pieces.findIndex((piece) => piece.type === "village-lantern");
  assert.ok(trail >= 0);
  assert.ok(village >= 0 && village !== trail);
  const selected = started.pieces[trail];
  assert.ok(selected);
  assert.equal(isPieceId(selected.type), true);
  assert.equal(isPieceId("village-lantern"), true);
  // Off-grid so a later snap would be obvious; the turn is a quarter so yaw is easy to compare.
  const moved = turnPiece(movePiece(selected, { x: selected.position[0] + 1.25, z: selected.position[2] - 0.8 }, false));
  const edited = started.pieces.map((piece, index) => (index === trail ? moved : piece));
  const kept = removePiece(edited, village);
  const saved = encodeLayout(kept, null, true, true);
  const root = mkdtempSync(path.join(tmpdir(), "quoin-lantern-"));
  try {
    const written = writeYardLayout(root, saved);
    assert.equal(written.ok, true);
    const loaded = readYardLayout(root);
    assert.equal(loaded.ok, true);
    if (!loaded.ok) {
      return;
    }
    // Opening the yard must not put the original lanterns back over the edit.
    const again = placeAutoLanterns(loaded);
    const trails = again.pieces.filter((piece) => piece.type === "elleta-lantern");
    const villages = again.pieces.filter((piece) => piece.type === "village-lantern");
    assert.equal(trails.length, 1);
    assert.equal(trails[0]?.position[0], moved.position[0]);
    assert.equal(trails[0]?.position[2], moved.position[2]);
    assert.equal(trails[0]?.rotation[1], moved.rotation[1]);
    assert.equal(villages.length, 1);
    assert.equal(again.lanterns, true);
    // The porch and the front approach no longer build those lanterns into the cabin.
    const outside = readFileSync(new URL("../src/outside.ts", import.meta.url), "utf8");
    const porch = outside.slice(outside.indexOf("function buildPorch"), outside.indexOf("function buildTerrain"));
    const approach = outside.slice(outside.indexOf("function buildFrontApproach"), outside.indexOf("function buildChimneySmoke"));
    assert.doesNotMatch(porch, /makeWallLantern/);
    assert.doesNotMatch(approach, /makeWallLantern/);
    const builder = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
    assert.match(builder, /placeAutoLanterns/);
    const hall = readFileSync(new URL("../src/yard-scene.ts", import.meta.url), "utf8");
    assert.match(hall, /placeAutoLanterns/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
