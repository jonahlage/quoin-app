import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionKeysToClear } from "../src/cabin-session.ts";

/**
 * Sign-out drops shelf and arrival cache keys, including an empty shelf prefix, and leaves the sound choice.
 */
test("sign-out clears shelf and arrival cache keys and leaves the sound choice", () => {
  const keys = [
    "quoin-shelf:abc",
    "quoin-arrival:token",
    "quoin-sound",
    "other",
    "quoin-shelf:",
  ];
  // Sound and unrelated keys must survive; only the cabin caches are session-bound.
  assert.deepEqual(sessionKeysToClear(keys), ["quoin-shelf:abc", "quoin-arrival:token", "quoin-shelf:"]);
});
