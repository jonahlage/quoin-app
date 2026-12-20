import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Group, PointLight } from "three";
import { attachWarmGlow, glowKind, tickWarmGlow } from "../src/piece-glow.ts";

/**
 * Campfires and lanterns get a warm point light; logs, firewood, lamps, torches, and chimneys do not.
 */
test("campfires and lanterns carry a warm light, and other pieces do not", () => {
  for (const type of ["nature-campfire", "survival-pit", "twelf-fire", "saltwind-fire", "elleta-fire", "village-fire"]) {
    assert.equal(glowKind(type), "fire", type);
  }
  for (const type of ["lantern", "town-lantern", "twelf-lantern", "elleta-lantern", "village-lantern"]) {
    assert.equal(glowKind(type), "lantern", type);
  }
  for (const type of ["log", "firewood", "saltwind-lamp", "elleta-torch", "town-chimney"]) {
    assert.equal(glowKind(type), null, type);
  }
  const fire = new Group();
  attachWarmGlow(fire, "nature-campfire");
  const lantern = new Group();
  attachWarmGlow(lantern, "village-lantern");
  const log = new Group();
  attachWarmGlow(log, "log");
  assert.equal(fire.getObjectByName("warm-glow") instanceof PointLight, true);
  assert.equal(lantern.getObjectByName("warm-glow") instanceof PointLight, true);
  assert.equal(log.getObjectByName("warm-glow"), undefined);
});

/**
 * The glow holds still when motion is reduced, flickers gently otherwise, and stays within a small band of its base.
 */
test("the glow flickers gently and holds still when motion is reduced", () => {
  const fire = new Group();
  attachWarmGlow(fire, "elleta-fire");
  const light = fire.getObjectByName("warm-glow");
  assert.ok(light instanceof PointLight);
  light.userData.phase = 0.2;
  const base = Number(light.userData.base);
  tickWarmGlow(fire, 0.4, true);
  assert.equal(light.intensity, base);
  tickWarmGlow(fire, 0.4, false);
  const moved = light.intensity;
  tickWarmGlow(fire, 1.7, false);
  assert.notEqual(light.intensity, moved);
  // A 10% band keeps the flicker visible without a strobe.
  assert.ok(Math.abs(light.intensity - base) < base * 0.1);
});

/**
 * The builder ticks placed glow, the saved yard attaches it, and the hall ticks the saved glow.
 */
test("the builder and the saved yard both tick the warm lights", () => {
  const builder = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  const yard = readFileSync(new URL("../src/yard-scene.ts", import.meta.url), "utf8");
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  assert.match(builder, /tickWarmGlow\(placedRoot, time, reduceMotion\)/);
  assert.match(yard, /attachWarmGlow/);
  assert.match(hall, /tickSavedGlow\(time, reducedMotion\(\)\)/);
});
