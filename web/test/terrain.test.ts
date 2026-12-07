import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Mesh } from "three";
import { readYardLayout, writeYardLayout } from "../dev/yard-file.ts";
import { makeTerrainMesh } from "../src/terrain-mesh.ts";
import { applyBrush, blankTerrain, heightAt, mountainRing, setWaterLevel, terrainEdited, HEIGHT_MAX, HEIGHT_MIN, TERRAIN_N, TERRAIN_STEP, TERRAIN_X0, TERRAIN_Z0 } from "../src/terrain.ts";
import { tickWater } from "../src/terrain-mesh.ts";
import { decodeLayout, encodeLayout } from "../src/yard-layout.ts";

test("mountains ring a blank yard and stay a normal raise", () => {
  const span = TERRAIN_N + 1;
  const center = Math.floor(TERRAIN_N / 2) * span + Math.floor(TERRAIN_N / 2);
  const ring = mountainRing(blankTerrain());
  assert.equal(ring.heights[center], 0);
  const west = TERRAIN_X0;
  const east = TERRAIN_X0 + TERRAIN_N * TERRAIN_STEP;
  const north = TERRAIN_Z0;
  const south = TERRAIN_Z0 + TERRAIN_N * TERRAIN_STEP;
  const at = (x: number, z: number): number => {
    const ix = Math.round((x - TERRAIN_X0) / TERRAIN_STEP);
    const iz = Math.round((z - TERRAIN_Z0) / TERRAIN_STEP);
    return ring.heights[iz * span + ix] ?? 0;
  };
  assert.ok(at(west, 0) > 4);
  assert.ok(at(east, 0) > 4);
  assert.ok(at(0, north) > 4);
  assert.ok(at(0, south) > 4);
  assert.ok((ring.heights[0] ?? 0) > 1);
  assert.ok((ring.heights[TERRAIN_N * span + TERRAIN_N] ?? 0) > 1);
  assert.ok(ring.heights.every((height) => height >= HEIGHT_MIN && height <= HEIGHT_MAX));
  const lowered = applyBrush(ring, "lower", west, 0, 3, 1);
  const ix = Math.round((west - TERRAIN_X0) / TERRAIN_STEP);
  const iz = Math.round((0 - TERRAIN_Z0) / TERRAIN_STEP);
  assert.ok((lowered.heights[iz * span + ix] ?? 0) < at(west, 0));
});

test("the starting yard is wide, and an older yard still sits in the middle", () => {
  assert.equal(TERRAIN_N * TERRAIN_STEP, 64);
  assert.equal(TERRAIN_X0, -32);
  assert.equal(TERRAIN_Z0, -32);
  const raised = applyBrush(blankTerrain(), "raise", 24, 0, 2, 1);
  const span = TERRAIN_N + 1;
  const ix = Math.round((24 - TERRAIN_X0) / TERRAIN_STEP);
  const iz = Math.round((0 - TERRAIN_Z0) / TERRAIN_STEP);
  assert.ok((raised.heights[iz * span + ix] ?? 0) > 0.4);
  const oldN = 32;
  const oldSpan = oldN + 1;
  const oldHeights = Array(oldSpan * oldSpan).fill(0);
  oldHeights[16 * oldSpan + 16] = 3;
  const oldPaint = Array(oldN * oldN).fill("grass");
  oldPaint[16 * oldN + 16] = "stone";
  const decoded = decodeLayout({
    pieces: [],
    cabin: true,
    terrain: { heights: oldHeights, paint: oldPaint, waterLevel: 0.2 },
  });
  assert.equal(decoded.ok, true);
  if (!decoded.ok || !decoded.terrain) {
    assert.fail("an older yard was dropped");
    return;
  }
  const center = Math.floor(TERRAIN_N / 2) * span + Math.floor(TERRAIN_N / 2);
  assert.equal(decoded.terrain.heights[center], 3);
  assert.equal(decoded.terrain.heights[0], 0);
  const cell = Math.floor(TERRAIN_N / 2) * TERRAIN_N + Math.floor(TERRAIN_N / 2);
  assert.equal(decoded.terrain.paint[cell], "stone");
  assert.equal(decoded.terrain.waterLevel, 0.2);
  assert.equal(decoded.terrain.heights.length, span * span);
});

test("a blank yard digs far below the old floor and still builds up", () => {
  const center = Math.floor(TERRAIN_N / 2) * (TERRAIN_N + 1) + Math.floor(TERRAIN_N / 2);
  let dug = blankTerrain();
  for (let stroke = 0; stroke < 48; stroke += 1) {
    dug = applyBrush(dug, "lower", 0, 0, 1, 1);
  }
  assert.ok(dug.heights[center] <= -24, `dug only to ${dug.heights[center]}`);
  assert.equal(dug.heights[0], 0);
  let built = blankTerrain();
  for (let stroke = 0; stroke < 48; stroke += 1) {
    built = applyBrush(built, "raise", 0, 0, 1, 1);
  }
  assert.ok(built.heights[center] >= 24, `raised only to ${built.heights[center]}`);
  const decoded = decodeLayout(JSON.parse(encodeLayout([], dug)));
  assert.equal(decoded.ok, true);
  if (!decoded.ok || !decoded.terrain) {
    assert.fail("a deep hole was dropped");
    return;
  }
  assert.ok(decoded.terrain.heights[center] <= -24);
});

test("raise, lower, and smooth change the ground height", () => {
  const flat = blankTerrain();
  const raised = applyBrush(flat, "raise", 0, 0, 2, 0.5);
  const center = Math.floor(TERRAIN_N / 2) * (TERRAIN_N + 1) + Math.floor(TERRAIN_N / 2);
  assert.ok(raised.heights[center] > 0.4);
  assert.equal(raised.heights[0], 0);
  assert.equal(flat.heights[center], 0);
  const lowered = applyBrush(raised, "lower", 0, 0, 2, 0.5);
  assert.ok(lowered.heights[center] < raised.heights[center]);
  const spike = blankTerrain();
  spike.heights[center] = 2;
  const smoothed = applyBrush(spike, "smooth", 0, 0, 2, 1);
  assert.ok(smoothed.heights[center] < 1);
  assert.ok(smoothed.heights[center] > 0);
  assert.ok(Math.abs(heightAt(raised, 0, 0) - raised.heights[center]) < 0.001);
  assert.equal(heightAt(raised, 80, 80), 0);
});

test("flatten pulls a bump toward one height and leaves far ground alone", () => {
  const bump = blankTerrain();
  const center = Math.floor(TERRAIN_N / 2) * (TERRAIN_N + 1) + Math.floor(TERRAIN_N / 2);
  bump.heights[center] = 2;
  bump.heights[center + 1] = 1.4;
  const flat = applyBrush(bump, "flatten", 0, 0, 2, 1, 0);
  assert.ok(flat.heights[center] < 0.15);
  assert.ok(flat.heights[center + 1] < 0.5);
  assert.ok(flat.heights[center + 1] > 0);
  assert.equal(flat.heights[0], 0);
  assert.equal(bump.heights[center], 2);
});

test("grass, dirt, and stone paint the ground without lifting it", () => {
  const painted = applyBrush(blankTerrain(), "dirt", 0, 0, 1.2);
  const near = painted.paint[Math.floor(TERRAIN_N / 2) * TERRAIN_N + Math.floor(TERRAIN_N / 2)];
  assert.equal(near, "dirt");
  assert.equal(painted.paint[0], "grass");
  assert.ok(painted.heights.every((height) => height === 0));
  const stone = applyBrush(painted, "stone", 0, 0, 1.2);
  assert.equal(stone.paint[Math.floor(TERRAIN_N / 2) * TERRAIN_N + Math.floor(TERRAIN_N / 2)], "stone");
  assert.equal(terrainEdited(blankTerrain()), false);
  assert.equal(terrainEdited(painted), true);
});

test("snow and path color the ground and come back from a saved layout", () => {
  const snow = applyBrush(blankTerrain(), "snow", 0, 0, 1.2);
  const cell = Math.floor(TERRAIN_N / 2) * TERRAIN_N + Math.floor(TERRAIN_N / 2);
  assert.equal(snow.paint[cell], "snow");
  assert.equal(snow.paint[0], "grass");
  assert.ok(snow.heights.every((height) => height === 0));
  const path = applyBrush(snow, "path", 0, 0, 1.2);
  assert.equal(path.paint[cell], "path");
  const decoded = decodeLayout(JSON.parse(encodeLayout([], path)));
  assert.equal(decoded.ok, true);
  if (!decoded.ok || !decoded.terrain) {
    assert.fail("snow and path were dropped");
    return;
  }
  assert.equal(decoded.terrain.paint[cell], "path");
  const mesh = makeTerrainMesh(decoded.terrain);
  const ground = mesh.getObjectByName("builder-ground") as Mesh;
  const colors = ground.geometry.getAttribute("color");
  let foundPath = false;
  for (let index = 0; index < colors.count; index += 1) {
    if (colors.getX(index) > colors.getY(index) && colors.getY(index) > colors.getZ(index)) {
      foundPath = true;
    }
  }
  assert.equal(foundPath, true);
  mesh.traverse((node) => {
    const item = node as Mesh;
    item.geometry?.dispose();
    const material = item.material;
    if (Array.isArray(material)) {
      for (const entry of material) {
        entry.dispose();
      }
    } else {
      material?.dispose();
    }
  });
});

test("a flat yard is saved without ground, and a shaped yard comes back", () => {
  const file = JSON.parse(readFileSync(new URL("../layouts/yard.json", import.meta.url), "utf8")) as {
    terrain?: unknown;
  };
  assert.equal(file.terrain, undefined);
  const plain = decodeLayout(JSON.parse(encodeLayout([])));
  assert.equal(plain.ok, true);
  if (plain.ok) {
    assert.equal(plain.terrain, null);
  }
  const shaped = applyBrush(blankTerrain(), "raise", 0, 0, 2, 0.5);
  const decoded = decodeLayout(JSON.parse(encodeLayout([], shaped)));
  assert.equal(decoded.ok, true);
  if (decoded.ok && decoded.terrain) {
    assert.ok(decoded.terrain.heights[Math.floor(TERRAIN_N / 2) * (TERRAIN_N + 1) + Math.floor(TERRAIN_N / 2)] > 0.4);
  } else {
    assert.fail("shaped ground was dropped");
  }
  const bad = decodeLayout({ pieces: [], terrain: { heights: [9], paint: ["mud"] } });
  assert.equal(bad.ok, false);
});

test("saving the yard keeps the shaped ground", () => {
  const root = mkdtempSync(path.join(tmpdir(), "quoin-ground-"));
  try {
    const shaped = applyBrush(blankTerrain(), "dirt", 0, 0, 1.2);
    const written = writeYardLayout(root, encodeLayout([], shaped));
    assert.equal(written.ok, true);
    const again = readYardLayout(root);
    assert.equal(again.ok, true);
    const cell = Math.floor(TERRAIN_N / 2) * TERRAIN_N + Math.floor(TERRAIN_N / 2);
    if (again.ok && again.terrain) {
      assert.equal(again.terrain.paint[cell], "dirt");
    } else {
      assert.fail("ground was dropped on save");
    }
    const refused = writeYardLayout(root, "{\"pieces\":[],\"terrain\":{\"heights\":[1],\"paint\":[\"mud\"]}}");
    assert.equal(refused.ok, false);
    const still = readYardLayout(root);
    if (still.ok && still.terrain) {
      assert.equal(still.terrain.paint[cell], "dirt");
    } else {
      assert.fail("a bad ground replaced the saved yard");
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("water digs a bed, sits at one level, and comes back", () => {
  const painted = applyBrush(blankTerrain(), "water", 0, 0, 1.2, 1);
  const cell = Math.floor(TERRAIN_N / 2) * TERRAIN_N + Math.floor(TERRAIN_N / 2);
  const center = Math.floor(TERRAIN_N / 2) * (TERRAIN_N + 1) + Math.floor(TERRAIN_N / 2);
  assert.equal(painted.paint[cell], "water");
  assert.ok(painted.heights[center] < -0.2);
  assert.equal(painted.heights[0], 0);
  const raised = setWaterLevel(painted, 0.5);
  assert.equal(raised.waterLevel, 0.5);
  assert.equal(raised.paint[cell], "water");
  const decoded = decodeLayout(JSON.parse(encodeLayout([], raised)));
  assert.equal(decoded.ok, true);
  if (!decoded.ok || !decoded.terrain) {
    assert.fail("water was dropped");
    return;
  }
  assert.equal(decoded.terrain.paint[cell], "water");
  assert.equal(decoded.terrain.waterLevel, 0.5);
  assert.ok(decoded.terrain.heights[center] < -0.2);
  const old = decodeLayout({
    pieces: [],
    terrain: { heights: painted.heights, paint: painted.paint },
  });
  assert.equal(old.ok, true);
  if (old.ok && old.terrain) {
    assert.equal(old.terrain.waterLevel, 0);
  }
  const mesh = makeTerrainMesh(decoded.terrain);
  const water = mesh.getObjectByName("builder-water") as Mesh;
  assert.ok(water);
  const positions = water.geometry.getAttribute("position");
  for (let index = 0; index < positions.count; index += 1) {
    assert.ok(Math.abs(positions.getY(index) - 0.53) < 0.001);
  }
  const colors = water.geometry.getAttribute("color");
  assert.ok(colors.getZ(0) > colors.getX(0));
  tickWater(mesh, 1.25);
  const material = mesh.userData.waterMaterial as { uniforms: { uTime: { value: number } } };
  assert.equal(material.uniforms.uTime.value, 1.25);
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const yard = readFileSync(new URL("../src/yard-scene.ts", import.meta.url), "utf8");
  assert.match(page, /id="builder-water-level"/);
  assert.match(scene, /tickWater/);
  assert.match(scene, /builder-water-level/);
  assert.match(yard, /tickSavedWater/);
  mesh.traverse((node) => {
    const item = node as Mesh;
    item.geometry?.dispose();
    const entry = item.material;
    if (Array.isArray(entry)) {
      for (const material of entry) {
        material.dispose();
      }
    } else {
      entry?.dispose();
    }
  });
});

test("the builder can shape the ground and the cabin shows that ground", () => {
  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const yard = readFileSync(new URL("../src/yard-scene.ts", import.meta.url), "utf8");
  assert.match(page, /id="builder-ground"/);
  assert.match(page, /Raise, Lower, Smooth, and Flatten/);
  assert.match(page, /id="builder-size"/);
  assert.match(page, /id="builder-strength"/);
  assert.match(scene, /builder-size/);
  assert.match(scene, /builder-strength/);
  assert.match(scene, /applyBrush/);
  assert.match(yard, /terrainEdited/);
  assert.match(yard, /makeTerrainMesh/);
});
