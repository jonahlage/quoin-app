import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleDrafts } from "../src/shelf-rows.ts";

/**
 * The shelf keeps only scrolls this identity can open and drops locked rows.
 */
test("the shelf shows only scrolls this identity can open", () => {
  const rows = [
    { id: "a", title: "Mine", locked: false },
    { id: "b", title: "Sealed", locked: true },
  ];
  assert.deepEqual(visibleDrafts(rows), [{ id: "a", title: "Mine", locked: false }]);
});

/**
 * An identity that cannot open any scroll sees an empty shelf, not locked titles.
 */
test("a new identity that cannot open any scroll sees an empty shelf", () => {
  assert.deepEqual(visibleDrafts([
    { id: "b", title: "Other hearth", locked: true },
    { id: "c", title: "Sealed", locked: true },
  ]), []);
});
