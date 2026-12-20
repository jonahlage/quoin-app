import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { arrivalBlocked, arrivalBlockedNotice } from "../src/arrival-gate.ts";

/**
 * A scroll already on the table blocks opening a delivery, and the notice asks to store that scroll first.
 */
test("a scroll on the table keeps a delivery closed", () => {
  assert.equal(arrivalBlocked(true), true);
  assert.equal(arrivalBlocked(false), false);
  assert.equal(arrivalBlockedNotice(), "Save and store the scroll on the table before you read this one.");
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const open = main.slice(main.indexOf("async function openArrival"), main.indexOf("ravenArrival.addEventListener"));
  const gate = open.indexOf("arrivalBlocked");
  const receive = open.indexOf("receiveLetter");
  // The gate must run before the letter is received, or a table scroll would be replaced.
  assert.ok(gate >= 0 && gate < receive);
  assert.match(open, /notice\(arrivalBlockedNotice\(\)\)/);
});
