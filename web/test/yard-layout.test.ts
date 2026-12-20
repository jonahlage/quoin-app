import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { decodeLayout, encodeLayout, layoutFileLine } from "../src/yard-layout.ts";
import { readYardLayout, writeYardLayout, yardLayoutPath } from "../dev/yard-file.ts";

const vite = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
const program = readFileSync(new URL("../../api/Program.cs", import.meta.url), "utf8");

const sample = {
  type: "log" as const,
  position: [1.25, 0, -3.5] as [number, number, number],
  rotation: [0, 0.4, 0] as [number, number, number],
  scale: [1, 1, 1] as [number, number, number],
};

/**
 * Encoding and decoding a layout keeps piece type, position, rotation, and scale, and a missing cabin line still shows the cabin.
 */
test("a layout round-trips piece type, position, rotation, and scale", () => {
  const decoded = decodeLayout(JSON.parse(encodeLayout([sample])));
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.deepEqual(decoded.pieces, [sample]);
    assert.equal(decoded.cabin, true);
  }
});

/**
 * A lifted or sunk piece keeps its height in the layout file.
 */
test("a lifted piece keeps its height in the layout file", () => {
  const high = { ...sample, position: [1.25, 3.5, -3.5] as [number, number, number] };
  const low = { ...sample, type: "rock" as const, position: [0, -1.5, 1] as [number, number, number] };
  const text = encodeLayout([high, low]);
  assert.match(text, /3\.5/);
  assert.match(text, /-1\.5/);
  const decoded = decodeLayout(JSON.parse(text));
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.pieces[0]?.position[1], 3.5);
    assert.equal(decoded.pieces[1]?.position[1], -1.5);
  }
});

/**
 * A position off the grid survives the layout file, including a lifted height.
 */
test("a position off the grid survives the layout file", () => {
  const odd = { ...sample, position: [0.13, 1.37, -0.07] as [number, number, number] };
  const text = encodeLayout([odd]);
  assert.match(text, /0\.13/);
  assert.match(text, /1\.37/);
  assert.match(text, /-0\.07/);
  const decoded = decodeLayout(JSON.parse(text));
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.deepEqual(decoded.pieces[0]?.position, [0.13, 1.37, -0.07]);
  }
});

/**
 * A layout with no cabin line still shows the cabin, and a showing cabin is left out of the file.
 */
test("a layout with no cabin line still shows the cabin", () => {
  const decoded = decodeLayout({ pieces: [] });
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.cabin, true);
    assert.equal(decoded.terrain, null);
  }
  assert.equal(encodeLayout([]).includes("cabin"), false);
});

/**
 * A layout can say the cabin is gone and still round-trip. A cabin value that is not a boolean is refused.
 */
test("a layout can say the cabin is gone and still round-trip", () => {
  const text = encodeLayout([], null, false);
  assert.match(text, /"cabin": false/);
  const decoded = decodeLayout(JSON.parse(text));
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.cabin, false);
    assert.deepEqual(decoded.pieces, []);
    assert.equal(decoded.terrain, null);
  }
  assert.equal(decodeLayout({ pieces: [], cabin: "no" }).ok, false);
  assert.match(vite, /encodeLayout\(read\.pieces, read\.terrain, read\.cabin, read\.lanterns\)/);
  assert.match(vite, /encodeLayout\(written\.pieces, written\.terrain, written\.cabin, written\.lanterns\)/);
});

/**
 * A saved yard keeps a single table. A second table is dropped, and other pieces stay.
 */
test("a saved yard keeps a single table", () => {
  const table = {
    type: "table" as const,
    position: [1, 0.5, 2] as [number, number, number],
    rotation: [0, 1, 0] as [number, number, number],
    scale: [1, 1, 1] as [number, number, number],
  };
  const extra = { ...table, position: [3, 0, 3] as [number, number, number] };
  const decoded = decodeLayout(JSON.parse(encodeLayout([table, extra, sample])));
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.deepEqual(decoded.pieces.filter((piece) => piece.type === "table"), [table]);
    assert.equal(decoded.pieces.some((piece) => piece.type === "log"), true);
  }
});

/**
 * A layout rejects an unknown piece and a size of zero.
 */
test("a layout rejects an unknown piece and a bad size", () => {
  const unknown = decodeLayout({
    pieces: [{ type: "dragon", position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }],
  });
  assert.equal(unknown.ok, false);
  const huge = decodeLayout({
    pieces: [{ type: "log", position: [0, 0, 0], rotation: [0, 0, 0], scale: [0, 1, 1] }],
  });
  assert.equal(huge.ok, false);
});

/**
 * Save writes only yard.json, load reads it back, a missing file still shows the cabin, and a bad write leaves the last good yard.
 */
test("save writes only the yard layout file and load reads it back", () => {
  const root = mkdtempSync(path.join(tmpdir(), "quoin-yard-"));
  try {
    const file = yardLayoutPath(root);
    assert.equal(path.basename(file), "yard.json");
    // A missing file is an empty yard with the cabin still showing.
    const missing = readYardLayout(root);
    assert.equal(missing.ok, true);
    if (missing.ok) {
      assert.equal(missing.cabin, true);
    }
    const written = writeYardLayout(root, encodeLayout([sample]));
    assert.equal(written.ok, true);
    const again = readYardLayout(root);
    assert.equal(again.ok, true);
    if (again.ok) {
      assert.deepEqual(again.pieces, [sample]);
    }
    assert.equal(readFileSync(file, "utf8").includes("dragon"), false);
    assert.equal(readFileSync(file, "utf8").includes("cabin"), false);
    const blank = writeYardLayout(root, encodeLayout([], null, false));
    assert.equal(blank.ok, true);
    if (blank.ok) {
      assert.equal(blank.cabin, false);
    }
    const blankRead = readYardLayout(root);
    assert.equal(blankRead.ok, true);
    if (blankRead.ok) {
      assert.equal(blankRead.cabin, false);
      assert.deepEqual(blankRead.pieces, []);
    }
    const restored = writeYardLayout(root, encodeLayout([sample]));
    assert.equal(restored.ok, true);
    assert.equal(readFileSync(file, "utf8").includes("cabin"), false);
    // A refused write must leave the last good yard on disk.
    const refused = writeYardLayout(root, "{\"pieces\":[{\"type\":\"dragon\"}]}");
    assert.equal(refused.ok, false);
    const still = readYardLayout(root);
    assert.equal(still.ok, true);
    if (still.ok) {
      assert.deepEqual(still.pieces, [sample]);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * Import says to choose a layout file, and the builder posts that line.
 */
test("import says to choose a layout file", () => {
  assert.equal(layoutFileLine(), "Choose a layout file.");
  const page = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
  const click = page.slice(page.indexOf('"#builder-import-open"'), page.indexOf("Imported the yard."));
  assert.match(click, /layoutFileLine\(/);
});

/**
 * The yard file is written by the Vite dev server. The cabin API does not serve that path.
 */
test("the yard file is written by the dev server, not the cabin API", () => {
  assert.match(vite, /apply:\s*"serve"/);
  assert.match(vite, /\/dev\/yard-layout/);
  assert.doesNotMatch(program, /yard-layout/);
  assert.doesNotMatch(program, /yard\.json/);
});
