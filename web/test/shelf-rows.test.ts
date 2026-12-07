import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleDrafts } from "../src/shelf-rows.ts";

test("the shelf shows only scrolls this identity can open", () => {
  const rows = [
    { id: "a", title: "Mine", locked: false },
    { id: "b", title: "Sealed", locked: true },
  ];
  assert.deepEqual(visibleDrafts(rows), [{ id: "a", title: "Mine", locked: false }]);
});

test("a new identity that cannot open any scroll sees an empty shelf", () => {
  assert.deepEqual(visibleDrafts([
    { id: "b", title: "Other hearth", locked: true },
    { id: "c", title: "Sealed", locked: true },
  ]), []);
});
