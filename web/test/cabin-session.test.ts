import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionKeysToClear } from "../src/cabin-session.ts";

test("sign-out clears shelf and arrival cache keys and leaves the sound choice", () => {
  const keys = [
    "quoin-shelf:abc",
    "quoin-arrival:token",
    "quoin-sound",
    "other",
    "quoin-shelf:",
  ];
  assert.deepEqual(sessionKeysToClear(keys), ["quoin-shelf:abc", "quoin-arrival:token", "quoin-shelf:"]);
});
