import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { bedGains, oneShotGap, outdoorLevel, outsideEarMix, stanceMix } from "../src/ambience-mix.ts";

test("outdoor beds get louder with the doors and fall silent when muted", () => {
  const shut = bedGains(outdoorLevel(0, false), false);
  const open = bedGains(outdoorLevel(1, false), false);
  const porch = bedGains(outdoorLevel(0, true), false, stanceMix(1, 0, 1));
  assert.ok(open.river > shut.river);
  assert.ok(open.frogs > shut.frogs);
  assert.ok(open.wind > shut.wind);
  assert.ok(open.crickets > shut.crickets);
  assert.ok(porch.river > open.river);
  const quiet = bedGains(1, true);
  assert.equal(quiet.fire, 0);
  assert.equal(quiet.river, 0);
  assert.equal(quiet.frogs, 0);
  assert.equal(quiet.wind, 0);
  assert.equal(quiet.crickets, 0);
});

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

test("the front door hears the same water, wind, and night as the porch", () => {
  const front = outsideEarMix(1, 0, 0);
  const porch = outsideEarMix(0, 1, 0);
  const frontBeds = bedGains(front.outdoors, false, front);
  const porchBeds = bedGains(porch.outdoors, false, porch);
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

test("owl and critter one-shots wait a varied but bounded time", () => {
  assert.ok(oneShotGap("owl", 0) >= 20000);
  assert.ok(oneShotGap("owl", 1) <= 52000);
  assert.ok(oneShotGap("critter", 0) >= 6000);
  assert.ok(oneShotGap("critter", 1) <= 20000);
  assert.ok(oneShotGap("owl", 0.2) < oneShotGap("owl", 0.8));
});

test("every committed recording is CC0 and named in the credits", () => {
  const credits = readFileSync(new URL("../audio/CREDITS.md", import.meta.url), "utf8");
  assert.match(credits, /CC0/);
  const files = readdirSync(new URL("../audio/", import.meta.url)).filter((name) => name.endsWith(".ogg"));
  assert.ok(files.length >= 6);
  for (const name of files) {
    assert.ok(credits.includes(name), name);
    const bytes = readFileSync(new URL("../audio/" + name, import.meta.url));
    assert.ok(bytes.length > 1000, name);
    assert.ok(bytes.length < 400_000, name);
  }
});

test("a coin lands as one recorded clink, not a handful", () => {
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const shortcut = main.slice(main.indexOf("playFoley(kind)") - 180, main.indexOf("playFoley(kind)"));
  assert.match(shortcut, /"coin"/);
  assert.doesNotMatch(main, /3120 \* t/);
  const credits = readFileSync(new URL("../audio/CREDITS.md", import.meta.url), "utf8");
  assert.match(credits, /Coin dropped flat/);
  assert.match(credits, /334938/);
  assert.doesNotMatch(credits, /Loose change dropping/);
});
