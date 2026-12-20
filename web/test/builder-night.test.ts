import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NIGHT_STORAGE, nightLine, nightLook, nightOn, nightValue, starField } from "../src/builder-night.ts";

/**
 * Switching night says Night or Day, and the scene posts that line.
 */
test("switching night says day or night", () => {
  assert.equal(nightLine(true), "Night.");
  assert.equal(nightLine(false), "Day.");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(scene, /note\(nightLine\(/);
});

/**
 * Night stays off until this browser stored it as on.
 */
test("night stays off until it is remembered", () => {
  assert.equal(nightOn(null), false);
  assert.equal(nightOn("off"), false);
  assert.equal(nightOn("on"), true);
  assert.equal(nightValue(true), "on");
  assert.equal(nightValue(false), "off");
  assert.equal(NIGHT_STORAGE, "quoin-builder-night");
});

/**
 * Night is a darker sky and fog, stronger moonlight, and a star field that sits above the yard.
 */
test("night is a dark sky with stars, a moon, and moonlight", () => {
  const day = nightLook(false);
  const night = nightLook(true);
  assert.ok(night.background < day.background);
  assert.ok(night.fog < day.fog);
  assert.ok(night.moonlight > day.moonlight);
  assert.equal(day.stars, 0);
  assert.ok(night.stars >= 80);
  const stars = starField(night.stars, 90);
  assert.equal(stars.length, night.stars * 3);
  // Each star is an x, y, z triple; y stays above the yard so stars are not in the ground.
  for (let i = 1; i < stars.length; i += 3) {
    assert.ok(stars[i] > 8);
  }

  const page = readFileSync(new URL("../builder.html", import.meta.url), "utf8");
  const scene = readFileSync(new URL("../src/builder-scene.ts", import.meta.url), "utf8");
  assert.match(page, /id="builder-night"/);
  assert.match(scene, /NIGHT_STORAGE/);
  assert.match(scene, /nightLook/);
  assert.match(scene, /starField/);
  assert.match(scene, /SphereGeometry/);
  assert.match(scene, /KeyN/);
});
