import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Color, Mesh, ShaderMaterial, type Object3D } from "three";
import { readYardLayout, writeYardLayout } from "../dev/yard-file.ts";
import { makeTerrainMesh } from "../src/terrain-mesh.ts";
import { applyBrush, blankTerrain, brushSizeLine, brushStrengthLine, heightAt, mountainRing, setWaterLevel, terrainEdited, waterLevelLine, HEIGHT_MAX, HEIGHT_MIN, TERRAIN_N, TERRAIN_STEP, TERRAIN_X0, TERRAIN_Z0, type Terrain } from "../src/terrain.ts";
import { tickWater } from "../src/terrain-mesh.ts";
import { decodeLayout, encodeLayout } from "../src/yard-layout.ts";

/**
 * Mountains ring a blank yard, leave the middle flat, stay inside the height limits, and can still be lowered.
 */
test("mountains ring a blank yard and stay a normal raise", () => {
  const span = TERRAIN_N + 1;
  const center = Math.floor(TERRAIN_N / 2) * span + Math.floor(TERRAIN_N / 2);
  const ring = mountainRing(blankTerrain());
  assert.equal(ring.heights[center], 0);
  const west = TERRAIN_X0;
  const east = TERRAIN_X0 + TERRAIN_N * TERRAIN_STEP;
  const north = TERRAIN_Z0;
  const south = TERRAIN_Z0 + TERRAIN_N * TERRAIN_STEP;
  /**
   * Height of the mountain ring at one world point.
   */
  const at = (x: number, z: number): number => {
    const ix = Math.round((x - TERRAIN_X0) / TERRAIN_STEP);
    const iz = Math.round((z - TERRAIN_Z0) / TERRAIN_STEP);
    return ring.heights[iz * span + ix] ?? 0;
  };
  // Each edge of the yard carries a ridge, and the corners rise too.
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

/**
 * The starting yard is 64 meters across. An older 32-meter yard still sits in the middle of the new grid.
 */
test("the starting yard is wide, and an older yard still sits in the middle", () => {
  assert.equal(TERRAIN_N * TERRAIN_STEP, 64);
  assert.equal(TERRAIN_X0, -32);
  assert.equal(TERRAIN_Z0, -32);
  const raised = applyBrush(blankTerrain(), "raise", 24, 0, 2, 1);
  const span = TERRAIN_N + 1;
  const ix = Math.round((24 - TERRAIN_X0) / TERRAIN_STEP);
  const iz = Math.round((0 - TERRAIN_Z0) / TERRAIN_STEP);
  assert.ok((raised.heights[iz * span + ix] ?? 0) > 0.4);
  // An older yard is half as wide; its center bump and paint must land on the new center.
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

/**
 * A blank yard can dig far below the old floor and still build up, and a deep hole survives the layout file.
 */
test("a blank yard digs far below the old floor and still builds up", () => {
  const center = Math.floor(TERRAIN_N / 2) * (TERRAIN_N + 1) + Math.floor(TERRAIN_N / 2);
  let dug = blankTerrain();
  // Many full-strength strokes, so the floor is not stuck at the old limit.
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

/**
 * Raise, lower, and smooth change the ground height under the brush and leave far ground alone.
 */
test("raise, lower, and smooth change the ground height", () => {
  const flat = blankTerrain();
  const raised = applyBrush(flat, "raise", 0, 0, 2, 0.5);
  const center = Math.floor(TERRAIN_N / 2) * (TERRAIN_N + 1) + Math.floor(TERRAIN_N / 2);
  assert.ok(raised.heights[center] > 0.4);
  assert.equal(raised.heights[0], 0);
  assert.equal(flat.heights[center], 0);
  const lowered = applyBrush(raised, "lower", 0, 0, 2, 0.5);
  assert.ok(lowered.heights[center] < raised.heights[center]);
  // A single spike should fall toward its neighbors without going flat.
  const spike = blankTerrain();
  spike.heights[center] = 2;
  const smoothed = applyBrush(spike, "smooth", 0, 0, 2, 1);
  assert.ok(smoothed.heights[center] < 1);
  assert.ok(smoothed.heights[center] > 0);
  assert.ok(Math.abs(heightAt(raised, 0, 0) - raised.heights[center]) < 0.001);
  assert.equal(heightAt(raised, 80, 80), 0);
});

/**
 * Flatten pulls a bump toward one height and leaves far ground alone. The original bump is unchanged.
 */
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

/**
 * Grass, dirt, and stone paint the ground without lifting it.
 */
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

/**
 * Snow and path color the ground without lifting it, come back from a saved layout, and the path shows as a warm mesh color.
 */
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
  // Path paint is warmer than grass: red above green, green above blue.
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

/**
 * A flat yard is saved without ground. A shaped yard comes back. Bad ground is refused.
 */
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

/**
 * Saving the yard keeps the shaped ground. A bad write leaves the last good ground.
 */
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
    // A refused write must leave the last good ground on disk.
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

/**
 * Water digs a bed, sits at one level, comes back from a save, and an older yard without a water line uses zero.
 */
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
  // An older layout with no waterLevel still loads, at the old line of zero.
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
    assert.ok(Math.abs(positions.getY(index) - 0.5) < 0.001);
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

/**
 * Shoreline foam marks water that touches land. Open water in the middle of a pool has no foam.
 */
test("shoreline foam marks water that touches land", () => {
  const terrain = blankTerrain();
  // One isolated water cell is all shore. A 3-by-3 pool has one open cell in the middle.
  terrain.paint[4 * TERRAIN_N + 4] = "water";
  for (let dz = 0; dz < 3; dz += 1) {
    for (let dx = 0; dx < 3; dx += 1) {
      terrain.paint[(20 + dz) * TERRAIN_N + (20 + dx)] = "water";
    }
  }
  const mesh = makeTerrainMesh(terrain);
  const water = mesh.getObjectByName("builder-water") as Mesh;
  assert.ok(water);
  const foam = water.geometry.getAttribute("foam");
  assert.ok(foam, "water has no foam mask");
  const positions = water.geometry.getAttribute("position");
  const colors = water.geometry.getAttribute("color");
  let cursor = 0;
  for (let iz = 0; iz < TERRAIN_N; iz += 1) {
    for (let ix = 0; ix < TERRAIN_N; ix += 1) {
      if (terrain.paint[iz * TERRAIN_N + ix] !== "water") {
        continue;
      }
      // Cell 21,21 is the middle of the 3-by-3 pool, so those four corners are open water.
      const openWater = ix === 21 && iz === 21;
      for (let corner = 0; corner < 4; corner += 1) {
        assert.equal(foam.getX(cursor), openWater ? 0 : 1);
        assert.ok(Math.abs(positions.getY(cursor) - terrain.waterLevel) < 0.001);
        assert.ok(colors.getZ(cursor) > colors.getX(cursor));
        cursor += 1;
      }
    }
  }
  assert.equal(cursor, 40);
  const material = water.material as ShaderMaterial;
  assert.match(material.vertexShader, /attribute float foam/);
  assert.match(material.fragmentShader, /vFoam/);
  assert.match(material.fragmentShader, /uFoam/);
  const tone = material.uniforms.uFoam?.value as Color;
  assert.equal(tone?.getHexString(), "f4f1ea");
  mesh.traverse((node) => {
    const item = node as Mesh;
    item.geometry?.dispose();
    const entry = item.material;
    if (Array.isArray(entry)) {
      for (const one of entry) {
        one.dispose();
      }
    } else {
      entry?.dispose();
    }
  });
});

/**
 * Deeper water is darker and less transparent. Every water vertex still sits on the water line.
 */
test("deeper water is darker and less transparent", () => {
  const terrain = blankTerrain();
  terrain.paint[10 * TERRAIN_N + 10] = "water";
  const span = TERRAIN_N + 1;
  // One cell with a water-line corner, a half-meter shelf, and a 1.5 meter pit.
  terrain.heights[10 * span + 10] = 0;
  terrain.heights[10 * span + 11] = -0.5;
  terrain.heights[11 * span + 11] = -1.5;
  terrain.heights[11 * span + 10] = -1.5;
  const mesh = makeTerrainMesh(terrain);
  const water = mesh.getObjectByName("builder-water") as Mesh;
  assert.ok(water);
  const depth = water.geometry.getAttribute("depth");
  assert.ok(depth, "water has no depth");
  const alpha = water.geometry.getAttribute("alpha");
  assert.ok(alpha, "water has no depth alpha");
  const colors = water.geometry.getAttribute("color");
  const positions = water.geometry.getAttribute("position");
  const shallow = new Color(0x7eb8c4);
  const deep = new Color(0x06141c);
  const mid = shallow.clone().lerp(deep, 1 / 3);
  /**
   * True when a water vertex color matches the asked tone.
   */
  const expectColor = (index: number, tone: Color): void => {
    assert.ok(Math.abs(colors.getX(index) - tone.r) < 0.001);
    assert.ok(Math.abs(colors.getY(index) - tone.g) < 0.001);
    assert.ok(Math.abs(colors.getZ(index) - tone.b) < 0.001);
  };
  /**
   * Index of the water vertex at one grid corner.
   */
  const corner = (ix: number, iz: number): number => {
    const x = TERRAIN_X0 + ix * TERRAIN_STEP;
    const z = TERRAIN_Z0 + iz * TERRAIN_STEP;
    for (let index = 0; index < positions.count; index += 1) {
      if (Math.abs(positions.getX(index) - x) < 0.001 && Math.abs(positions.getZ(index) - z) < 0.001) {
        return index;
      }
    }
    assert.fail(`no water at ${ix},${iz}`);
    return -1;
  };
  const onLine = corner(10, 10);
  const shelf = corner(11, 10);
  const pit = corner(11, 11);
  const bank = corner(10, 11);
  assert.equal(depth.getX(onLine), 0);
  assert.equal(depth.getX(shelf), 0.5);
  assert.equal(depth.getX(pit), 1.5);
  assert.equal(depth.getX(bank), 1.5);
  assert.ok(Math.abs(alpha.getX(onLine) - 0.45) < 0.001);
  assert.ok(Math.abs(alpha.getX(shelf) - 0.6066667) < 0.001);
  assert.ok(Math.abs(alpha.getX(pit) - 0.92) < 0.001);
  assert.ok(Math.abs(alpha.getX(bank) - 0.92) < 0.001);
  expectColor(onLine, shallow);
  expectColor(shelf, mid);
  expectColor(pit, deep);
  expectColor(bank, deep);
  for (let index = 0; index < positions.count; index += 1) {
    assert.ok(Math.abs(positions.getY(index) - terrain.waterLevel) < 0.001);
  }
  const material = water.material as ShaderMaterial;
  assert.match(material.vertexShader, /attribute float alpha/);
  assert.match(material.fragmentShader, /vAlpha/);
  assert.match(material.fragmentShader, /vFoam/);
  mesh.traverse((node) => {
    const item = node as Mesh;
    item.geometry?.dispose();
    const entry = item.material;
    if (Array.isArray(entry)) {
      for (const one of entry) {
        one.dispose();
      }
    } else {
      entry?.dispose();
    }
  });
});

/**
 * Water shows the bed from a step to the side, using the dry dirt beside the pool rather than a wet tint.
 */
test("water shows the bed from a step to the side", () => {
  const terrain = blankTerrain();
  terrain.paint[10 * TERRAIN_N + 10] = "water";
  for (const [ix, iz] of [
    [11, 10],
    [12, 10],
    [11, 11],
    [12, 11],
  ]) {
    terrain.paint[iz * TERRAIN_N + ix] = "dirt";
  }
  const mesh = makeTerrainMesh(terrain);
  const water = mesh.getObjectByName("builder-water") as Mesh;
  assert.ok(water);
  const bed = water.geometry.getAttribute("bed");
  assert.ok(bed, "water has no refracted bed");
  const positions = water.geometry.getAttribute("position");
  const dirt = new Color(0x6b4a32);
  const wet = new Color(0x1c2a22);
  /**
   * Index of the water vertex at one grid corner.
   */
  const corner = (ix: number, iz: number): number => {
    const x = TERRAIN_X0 + ix * TERRAIN_STEP;
    const z = TERRAIN_Z0 + iz * TERRAIN_STEP;
    for (let index = 0; index < positions.count; index += 1) {
      if (Math.abs(positions.getX(index) - x) < 0.001 && Math.abs(positions.getZ(index) - z) < 0.001) {
        return index;
      }
    }
    assert.fail(`no water at ${ix},${iz}`);
    return -1;
  };
  for (const [ix, iz] of [
    [10, 10],
    [11, 10],
    [11, 11],
    [10, 11],
  ]) {
    const index = corner(ix, iz);
    assert.ok(Math.abs(bed.getX(index) - dirt.r) < 0.001);
    assert.ok(Math.abs(bed.getY(index) - dirt.g) < 0.001);
    assert.ok(Math.abs(bed.getZ(index) - dirt.b) < 0.001);
    assert.ok(Math.abs(bed.getX(index) - wet.r) > 0.05);
    assert.ok(Math.abs(positions.getY(index) - terrain.waterLevel) < 0.001);
  }
  const material = water.material as ShaderMaterial;
  assert.match(material.vertexShader, /attribute vec3 bed/);
  assert.match(material.fragmentShader, /vBed/);
  mesh.traverse((node) => {
    const item = node as Mesh;
    item.geometry?.dispose();
    const entry = item.material;
    if (Array.isArray(entry)) {
      for (const one of entry) {
        one.dispose();
      }
    } else {
      entry?.dispose();
    }
  });
});

/**
 * The water rises and falls in centimeter steps, stays near the line, and does not slide sideways.
 */
test("the water rises and falls in steps and stays near the line", () => {
  const terrain = blankTerrain();
  terrain.paint[10 * TERRAIN_N + 10] = "water";
  const mesh = makeTerrainMesh(terrain);
  const water = mesh.getObjectByName("builder-water") as Mesh;
  assert.ok(water);
  const positions = water.geometry.getAttribute("position");
  const rest: Array<[number, number, number]> = [];
  for (let index = 0; index < positions.count; index += 1) {
    rest.push([positions.getX(index), positions.getY(index), positions.getZ(index)]);
    assert.ok(Math.abs(positions.getY(index) - terrain.waterLevel) < 0.001);
  }
  /**
   * Water heights at one time, after checking each vertex stayed on its rest x and z and moved in 1 cm steps.
   */
  const sample = (time: number): number[] => {
    tickWater(mesh, time);
    const heights: number[] = [];
    for (let index = 0; index < positions.count; index += 1) {
      assert.ok(Math.abs(positions.getX(index) - rest[index][0]) < 0.001);
      assert.ok(Math.abs(positions.getZ(index) - rest[index][2]) < 0.001);
      const y = positions.getY(index);
      const lift = y - terrain.waterLevel;
      const steps = Math.round(lift / 0.01);
      assert.ok(steps >= 0 && steps <= 3);
      assert.ok(Math.abs(lift - steps * 0.01) < 0.0001);
      heights.push(y);
    }
    return heights;
  };
  const early = sample(0);
  const later = sample(1.6);
  assert.ok(early.some((height, index) => Math.abs(height - later[index]) > 0.001), "water did not rise or fall");
  mesh.traverse((node) => {
    const item = node as Mesh;
    item.geometry?.dispose();
    const entry = item.material;
    if (Array.isArray(entry)) {
      for (const one of entry) {
        one.dispose();
      }
    } else {
      entry?.dispose();
    }
  });
});

/**
 * The builder can shape the ground, and the cabin shows that ground.
 */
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

/**
 * Drops a mesh after a water assertion so the geometry does not linger.
 */
function disposeMesh(root: Object3D): void {
  root.traverse((node) => {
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
}

/**
 * Counts water vertices on the water line, on dry ground, and near one world point.
 */
function surveyWater(terrain: Terrain, near?: { x: number; z: number; radius: number }): {
  count: number;
  offLine: number;
  onDry: number;
  shore: number;
  near: number;
} {
  const mesh = makeTerrainMesh(terrain);
  const water = mesh.getObjectByName("builder-water") as Mesh | undefined;
  const survey = { count: 0, offLine: 0, onDry: 0, shore: 0, near: 0 };
  if (!water) {
    disposeMesh(mesh);
    return survey;
  }
  const positions = water.geometry.getAttribute("position");
  survey.count = positions.count;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    if (Math.abs(y - terrain.waterLevel) > 0.001) {
      survey.offLine += 1;
    }
    const ground = heightAt(terrain, x, z);
    if (ground > terrain.waterLevel + 0.02) {
      survey.onDry += 1;
    }
    if (Math.abs(ground - terrain.waterLevel) < 0.02) {
      survey.shore += 1;
    }
    if (near && Math.hypot(x - near.x, z - near.z) <= near.radius) {
      survey.near += 1;
    }
  }
  disposeMesh(mesh);
  return survey;
}

/**
 * Water on flat ground stays on the painted cells and on the water line.
 */
test("water on flat ground stays on the painted cells and on the water line", () => {
  const terrain = blankTerrain();
  const cell = 4 * TERRAIN_N + 4;
  terrain.paint[cell] = "water";
  const mesh = makeTerrainMesh(terrain);
  const water = mesh.getObjectByName("builder-water") as Mesh;
  assert.ok(water);
  const positions = water.geometry.getAttribute("position");
  assert.equal(positions.count, 4);
  for (let index = 0; index < positions.count; index += 1) {
    assert.ok(Math.abs(positions.getY(index)) < 0.001);
  }
  disposeMesh(mesh);
});

/**
 * Water sits flush on the bank, stays flush after a sculpt, and does not appear on dry ground or in an isolated pit with no painted water at that pit.
 */
test("water sits flush on the bank and stays flush after a sculpt", () => {
  const terrain = blankTerrain();
  const ix = 30;
  const iz = 30;
  terrain.paint[iz * TERRAIN_N + ix] = "water";
  const span = TERRAIN_N + 1;
  // One bank: water side dug down, dry side raised, so the shore crosses the water line.
  terrain.heights[iz * span + ix] = -1;
  terrain.heights[iz * span + ix + 1] = 1;
  terrain.heights[(iz + 1) * span + ix] = -1;
  terrain.heights[(iz + 1) * span + ix + 1] = 1;
  const crossX = TERRAIN_X0 + (ix + 0.5) * TERRAIN_STEP;
  const crossZ = TERRAIN_Z0 + iz * TERRAIN_STEP;
  const dryX = TERRAIN_X0 + (ix + 1) * TERRAIN_STEP;
  const before = surveyWater(terrain, { x: crossX, z: crossZ, radius: 0.02 });
  assert.equal(before.offLine, 0);
  assert.equal(before.onDry, 0);
  assert.ok(before.shore > 0);
  assert.ok(before.near > 0);
  const dry = surveyWater(terrain, { x: dryX, z: crossZ, radius: 0.02 });
  assert.equal(dry.near, 0);

  const sculpted = applyBrush(
    terrain,
    "raise",
    dryX,
    crossZ,
    0.4,
    1,
  );
  const after = surveyWater(sculpted);
  assert.equal(after.offLine, 0);
  assert.equal(after.onDry, 0);
  assert.ok(after.shore > 0);
  assert.ok(after.count > 0);

  // A dug pit far from the painted water must not grow a water surface of its own.
  const pit = blankTerrain();
  pit.paint[iz * TERRAIN_N + ix] = "water";
  const pitX = 10;
  const pitZ = 10;
  pit.heights[pitZ * span + pitX] = -2;
  pit.heights[pitZ * span + pitX + 1] = -2;
  pit.heights[(pitZ + 1) * span + pitX] = -2;
  pit.heights[(pitZ + 1) * span + pitX + 1] = -2;
  const isolated = surveyWater(pit, {
    x: TERRAIN_X0 + (pitX + 0.5) * TERRAIN_STEP,
    z: TERRAIN_Z0 + (pitZ + 0.5) * TERRAIN_STEP,
    radius: 1.5,
  });
  assert.equal(isolated.near, 0);
  assert.equal(isolated.offLine, 0);
});

/**
 * Moving the water level says where it sits.
 */
test("moving the water level says where it sits", () => {
  assert.equal(waterLevelLine(0), "Water level is 0.");
  assert.equal(waterLevelLine(0.4), "Water level is 0.4.");
  assert.equal(waterLevelLine(-1.5), "Water level is -1.5.");
  const page = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  assert.match(page, /waterLevelLine\(/);
});

/**
 * Moving the brush size says how wide it is.
 */
test("moving the brush size says how wide it is", () => {
  assert.equal(brushSizeLine(2), "Brush size is 2.");
  assert.equal(brushSizeLine(2.5), "Brush size is 2.5.");
  assert.equal(brushSizeLine(0.5), "Brush size is 0.5.");
  const page = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  assert.match(page, /brushSizeLine\(/);
});

/**
 * Moving the strength says how hard the brush pushes.
 */
test("moving the strength says how hard the brush pushes", () => {
  assert.equal(brushStrengthLine(0.2), "Strength is 0.2.");
  assert.equal(brushStrengthLine(0.4), "Strength is 0.4.");
  assert.equal(brushStrengthLine(0.05), "Strength is 0.05.");
  const page = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  assert.match(page, /brushStrengthLine\(/);
});
