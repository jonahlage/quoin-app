import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { bedGains, oneShotGap, outdoorLevel, outsideEarMix, stanceMix } from "../src/ambience-mix.ts";

/**
 * Outdoor beds rise as the doors open, the porch is louder than a shut room, and mute zeros every bed.
 */
test("outdoor beds get louder with the doors and fall silent when muted", () => {
  // Door openness 0 is shut; 1 is fully open. Porch stance uses the outdoor mix.
  const shut = bedGains(outdoorLevel(0, false), false);
  const open = bedGains(outdoorLevel(1, false), false);
  const porch = bedGains(outdoorLevel(0, true), false, stanceMix(1, 0, 1));
  assert.ok(open.river > shut.river);
  assert.ok(open.frogs > shut.frogs);
  assert.ok(open.wind > shut.wind);
  assert.ok(open.crickets > shut.crickets);
  // Standing on the porch hears more water than an open door from inside.
  assert.ok(porch.river > open.river);
  const quiet = bedGains(1, true);
  // Mute must silence every bed, including the indoor fire.
  assert.equal(quiet.fire, 0);
  assert.equal(quiet.river, 0);
  assert.equal(quiet.frogs, 0);
  assert.equal(quiet.wind, 0);
  assert.equal(quiet.crickets, 0);
});

/**
 * Each stance favours its own bed: fire inside, crickets at the front door, water and wind on the porch.
 */
test("stance beds favour fire inside, insects out front, and water on the porch", () => {
  const inside = bedGains(0, false, stanceMix(0, 0, 0));
  const front = bedGains(1, false, stanceMix(1, 1, 0));
  const porch = bedGains(1, false, stanceMix(1, 0, 1));
  assert.ok(inside.fire > front.fire);
  assert.ok(inside.fire > porch.fire);
  assert.ok(front.crickets > inside.crickets);
  assert.ok(front.crickets > porch.crickets);
  assert.ok(porch.river > front.river);
  assert.ok(porch.wind > inside.wind);
});

/**
 * The front door and the porch share the same outdoor water, wind, and night beds, and both are louder than inside.
 */
test("the front door hears the same water, wind, and night as the porch", () => {
  const front = outsideEarMix(1, 0, 0);
  const porch = outsideEarMix(0, 1, 0);
  const frontBeds = bedGains(front.outdoors, false, front);
  const porchBeds = bedGains(porch.outdoors, false, porch);
  // The two outdoor stands must hear the same porch mix, not a quieter front-door mix.
  assert.equal(front.porch, porch.porch);
  assert.equal(frontBeds.river, porchBeds.river);
  assert.equal(frontBeds.wind, porchBeds.wind);
  assert.equal(frontBeds.frogs, porchBeds.frogs);
  assert.ok(frontBeds.river > 0.4);
  assert.ok(frontBeds.wind > 0.2);
  const inside = outsideEarMix(0, 0, 0);
  assert.equal(inside.outdoors, 0);
  assert.ok(frontBeds.river > bedGains(inside.outdoors, false, inside).river);
});

/**
 * Owl and critter one-shots wait a random gap that stays inside a fixed window, and a later draw waits longer.
 */
test("owl and critter one-shots wait a varied but bounded time", () => {
  // 0 and 1 are the ends of the random draw, so they pin the shortest and longest waits.
  assert.ok(oneShotGap("owl", 0) >= 20000);
  assert.ok(oneShotGap("owl", 1) <= 52000);
  assert.ok(oneShotGap("critter", 0) >= 6000);
  assert.ok(oneShotGap("critter", 1) <= 20000);
  assert.ok(oneShotGap("owl", 0.2) < oneShotGap("owl", 0.8));
});

/**
 * Every committed ogg is named in the credits, marked CC0, and stays inside a sane file size.
 */
test("every committed recording is CC0 and named in the credits", () => {
  const credits = readFileSync(new URL("../audio/CREDITS.md", import.meta.url), "utf8");
  assert.match(credits, /CC0/);
  const files = readdirSync(new URL("../audio/", import.meta.url)).filter((name) => name.endsWith(".ogg"));
  assert.ok(files.length >= 6);
  for (const name of files) {
    // A missing name would mean a recording shipped without a credit line.
    assert.ok(credits.includes(name), name);
    const bytes = readFileSync(new URL("../audio/" + name, import.meta.url));
    assert.ok(bytes.length > 1000, name);
    assert.ok(bytes.length < 400_000, name);
  }
});

/**
 * A coin flip plays one recorded clink, and the credits name that recording rather than a handful of change.
 */
test("a coin lands as one recorded clink, not a handful", () => {
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  // The shortcut just before playFoley is where the coin kind is chosen.
  const shortcut = main.slice(main.indexOf("playFoley(kind)") - 180, main.indexOf("playFoley(kind)"));
  assert.match(shortcut, /"coin"/);
  // The old synthesised clink used this frequency; a recording must have replaced it.
  assert.doesNotMatch(main, /3120 \* t/);
  const credits = readFileSync(new URL("../audio/CREDITS.md", import.meta.url), "utf8");
  assert.match(credits, /Coin dropped flat/);
  assert.match(credits, /334938/);
  assert.doesNotMatch(credits, /Loose change dropping/);
});
