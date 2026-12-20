import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { holdArrivalCover } from "../src/arrival-cover.ts";

/**
 * The covering light stays fully up until the scene-ready promise settles, then the fade starts.
 */
test("the cover stays up until the scene is ready", async () => {
  const light = { style: { opacity: "0" } };
  const calls: number[] = [];
  /**
   * Finish the ready promise so the cover can lift.
   *
   * Takes no parameters. Returns nothing. Starts as a no-op until the
   * promise executor stores the real resolve. Side effects: resolves
   * the ready promise the cover is waiting on.
   */
  let release: () => void = () => {};
  // Hold the ready promise open so the cover cannot lift on the first tick.
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  holdArrivalCover(light, ready, (to) => {
    calls.push(to);
  });
  assert.equal(light.style.opacity, "1");
  assert.deepEqual(calls, []);
  release();
  await ready;
  // Fade target 0 is the cover lifting once the scene is in.
  assert.deepEqual(calls, [0]);
});

/**
 * A missing cover element still waits for the scene, then still asks the fade to lift.
 */
test("a missing cover still waits, then reveals", async () => {
  const calls: number[] = [];
  /**
   * Finish the ready promise so the missing cover can still reveal.
   *
   * Takes no parameters. Returns nothing. Starts as a no-op until the
   * promise executor stores the real resolve. Side effects: resolves
   * the ready promise the cover wait is holding.
   */
  let release: () => void = () => {};
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  holdArrivalCover(null, ready, (to) => {
    calls.push(to);
  });
  assert.deepEqual(calls, []);
  release();
  await ready;
  assert.deepEqual(calls, [0]);
});

/**
 * Boot places the writing desk and waits for the yard before the cover is allowed to lift.
 */
test("the login cover waits until the placed yard and the desk are in", () => {
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const boot = hall.slice(hall.indexOf("const sceneReady"), hall.indexOf("renderer.setAnimationLoop"));
  const desk = boot.indexOf("writingDesk.position.set");
  const cover = boot.indexOf("holdArrivalCover(");
  // The desk must already be in place, or the first frame would show an empty table.
  assert.ok(desk > 0 && cover > desk, "the desk is placed before the cover can lift");
  assert.match(boot.slice(0, cover), /sceneReady = yardReady\.then/);
  assert.match(boot.slice(cover, cover + 160), /sceneReady/);
});
