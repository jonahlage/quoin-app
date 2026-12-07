import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { sheetsFor, shiftMm } from "../src/imposition.ts";

type Pair = { left: number; right: number };
type SheetRow = { index: number; front: Pair; back: Pair };
type Spread = { pageCount: number; sheets: SheetRow[] };
type Creep = { pageCount: number; thicknessMm: number; shiftsMm: number[] };
type Fixture = { spreads: Spread[]; creep: Creep[] };

function near(actual: number, expected: number): void {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${actual} is not ${expected}`,
  );
}

function loadFixture(): Fixture {
  const start = dirname(fileURLToPath(import.meta.url));
  let dir = start;
  for (let i = 0; i < 6; i++) {
    const candidate = join(dir, "spec", "imposition.json");
    try {
      const parsed: unknown = JSON.parse(readFileSync(candidate, "utf8"));
      assert.ok(parsed && typeof parsed === "object");
      return parsed as Fixture;
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        dir = join(dir, "..");
        continue;
      }

      throw error;
    }
  }

  throw new Error("spec/imposition.json was not found above " + start);
}

function requireCreep(fixture: Fixture, pageCount: number, thicknessMm: number): Creep {
  const found = fixture.creep.find(
    (row) => row.pageCount === pageCount && Math.abs(row.thicknessMm - thicknessMm) < 1e-9,
  );
  assert.ok(found, `missing ${pageCount}-page creep at ${thicknessMm}`);
  return found;
}

test("spreads match the fixture and pairs sum to N + 1", () => {
  const fixture = loadFixture();
  assert.ok(fixture.spreads.length > 0);

  for (const group of fixture.spreads) {
    const actual = sheetsFor(group.pageCount);
    assert.equal(actual.length, group.sheets.length);
    assert.equal(actual.length, group.pageCount / 4);

    for (let i = 0; i < actual.length; i++) {
      const expect = group.sheets[i];
      const sheet = actual[i];
      assert.equal(sheet.sheet, expect.index);
      assert.deepEqual(sheet.front, expect.front);
      assert.deepEqual(sheet.back, expect.back);
      assert.equal(sheet.front.left + sheet.front.right, group.pageCount + 1);
      assert.equal(sheet.back.left + sheet.back.right, group.pageCount + 1);
    }
  }
});

test("16-page shifts match the fixture at 0.10 mm and 0.20 mm", () => {
  const fixture = loadFixture();
  for (const row of [requireCreep(fixture, 16, 0.1), requireCreep(fixture, 16, 0.2)]) {
    assert.equal(row.shiftsMm.length, row.pageCount / 4);
    for (let s = 0; s < row.shiftsMm.length; s++) {
      near(shiftMm(s, row.thicknessMm), row.shiftsMm[s]);
    }
  }
});

test("a thicker sheet never shifts less than a thinner one at the same index", () => {
  const fixture = loadFixture();
  assert.ok(fixture.creep.length > 1);

  for (const higher of fixture.creep) {
    for (const lower of fixture.creep) {
      if (higher.pageCount !== lower.pageCount || higher.thicknessMm <= lower.thicknessMm) {
        continue;
      }

      const count = Math.max(higher.shiftsMm.length, lower.shiftsMm.length);
      for (let s = 0; s < count; s++) {
        assert.ok(
          shiftMm(s, higher.thicknessMm) >= shiftMm(s, lower.thicknessMm),
          `sheet ${s} shifted less at ${higher.thicknessMm} than at ${lower.thicknessMm}`,
        );
      }
    }
  }
});
