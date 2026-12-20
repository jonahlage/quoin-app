import assert from "node:assert/strict";
import { test } from "node:test";
import { shiftMm } from "../src/imposition.ts";
import {
  foldPress,
  nextPage,
  previousPage,
  readerShiftMm,
  readingOrder,
  unfoldPress,
} from "../src/reader.ts";

/**
 * Reading order is pages 1 through N for 4, 8, and 16 page booklets.
 */
test("pages are 1..N for 4, 8, and 16", () => {
  assert.deepEqual(readingOrder(4), [1, 2, 3, 4]);
  assert.deepEqual(readingOrder(8), [1, 2, 3, 4, 5, 6, 7, 8]);

  const sixteen = readingOrder(16);
  assert.equal(sixteen.length, 16);
  for (let index = 0; index < sixteen.length; index++) {
    assert.equal(sixteen[index], index + 1);
  }
});

/**
 * Next and previous stop at the first and last page of each signature.
 */
test("next and previous clamp at the ends", () => {
  for (const pageCount of [4, 8, 16]) {
    assert.equal(previousPage(1, pageCount), 1);
    assert.equal(nextPage(pageCount, pageCount), pageCount);
    assert.equal(nextPage(1, pageCount), 2);
    assert.equal(previousPage(2, pageCount), 1);
    assert.equal(previousPage(pageCount, pageCount), pageCount - 1);
    assert.equal(nextPage(pageCount - 1, pageCount), pageCount);
  }
});

/**
 * The on-screen reader uses no creep shift, even though the press still shifts inner sheets.
 */
test("the reader shift is 0 for every sheet", () => {
  for (const pageCount of [4, 8, 16]) {
    const sheetCount = pageCount / 4;
    for (let sheet = 0; sheet < sheetCount; sheet++) {
      assert.equal(readerShiftMm(sheet), 0);
    }
  }

  // The press still creeps; the reader simply does not apply that shift.
  assert.ok(shiftMm(1, 0.2) > 0);
  assert.equal(readerShiftMm(1), 0);
  assert.equal(readerShiftMm(3), 0);
});

/**
 * Folding a press sheet to a page and unfolding it again keeps the same sheet index and side.
 */
test("the remembered press sheet index and side are the same after a fold and an unfold", () => {
  const outerFront = { sheet: 0, side: "front" as const };
  const folded = foldPress(outerFront);
  assert.equal(folded.page, 1);
  assert.deepEqual(unfoldPress(folded), outerFront);

  const innerBack = { sheet: 1, side: "back" as const };
  assert.deepEqual(unfoldPress(foldPress(innerBack)), innerBack);
});
