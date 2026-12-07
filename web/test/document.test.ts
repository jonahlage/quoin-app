import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { canonicalize, EMPTY_DOCUMENT, markFits } from "../src/document.ts";

test("a figure document canonicalizes in the historical field order", () => {
  const input = `{
    "title": "Field notes",
    "version": 1,
    "thicknessMm": 0.12,
    "runningHead": "Head",
    "pageCount": 8,
    "blocks": [
      { "text": "Say \\"hello\\"", "page": 1, "kind": "paragraph", "id": "blk_abcdefabcdef" },
      { "plate": "star", "page": 2, "kind": "figure", "id": "blk_0123456789ab", "caption": "North star" },
      { "text": "On the stone", "page": 1, "kind": "title", "id": "blk_fedcba987654" }
    ]
  }`;
  const expected = '{"blocks":[{"id":"blk_abcdefabcdef","kind":"paragraph","page":1,"text":"Say \\"hello\\""},{"caption":"North star","id":"blk_0123456789ab","kind":"figure","page":2,"plate":"star"},{"id":"blk_fedcba987654","kind":"title","page":1,"text":"On the stone"}],"pageCount":8,"runningHead":"Head","thicknessMm":0.12,"title":"Field notes","version":1}';
  const written = canonicalize(input);
  assert.ok(written);
  assert.equal(written.canonical, expected);
  assert.equal(written.title, "Field notes");
});

test("face sits between blocks and page count, and 0.30 shortens to 0.3", () => {
  const elegant = canonicalize(
    '{"title":"Notes","version":1,"thicknessMm":0.30,"runningHead":"","pageCount":8,"face":"elegant","blocks":[]}',
  );
  assert.ok(elegant);
  assert.equal(
    elegant.canonical,
    '{"blocks":[],"face":"elegant","pageCount":8,"runningHead":"","thicknessMm":0.3,"title":"Notes","version":1}',
  );
  const faceAt = elegant.canonical.indexOf('"face"');
  const blocksAt = elegant.canonical.indexOf('"blocks"');
  const pagesAt = elegant.canonical.indexOf('"pageCount"');
  assert.ok(blocksAt < faceAt && faceAt < pagesAt);

  const plain = canonicalize(EMPTY_DOCUMENT);
  assert.ok(plain);
  assert.equal(plain.canonical, EMPTY_DOCUMENT);
  assert.equal(plain.canonical.includes("face"), false);
});

test("typed faces, unknown plates, and short pages are refused", () => {
  assert.equal(
    canonicalize('{"blocks":[],"face":"typed","pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}'),
    null,
  );
  assert.equal(
    canonicalize('{"blocks":[{"caption":"No","id":"blk_0123456789ab","kind":"figure","page":1,"plate":"comet"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Nope","version":1}'),
    null,
  );
  assert.equal(
    canonicalize('{"blocks":[],"pageCount":6,"runningHead":"","thicknessMm":0.1,"title":"","version":1}'),
    null,
  );
});

test("a mark must sit on a real block", () => {
  const canonical = '{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Hello"},{"caption":"Plate","id":"blk_abcdefabcdef","kind":"figure","page":1,"plate":"star"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Anchors","version":1}';
  assert.equal(markFits(canonical, { blockId: "blk_0123456789ab", rangeStart: 0, rangeEnd: 5 }), true);
  assert.equal(markFits(canonical, { blockId: "blk_0123456789ab", rangeStart: 0, rangeEnd: 6 }), false);
  assert.equal(markFits(canonical, { blockId: "blk_000000000099", rangeStart: 0, rangeEnd: 1 }), false);
  assert.equal(markFits(canonical, { blockId: "blk_abcdefabcdef", rangeStart: 0, rangeEnd: 1 }), false);
  assert.equal(markFits(canonical, { blockId: "blk_abcdefabcdef", rangeStart: 0, rangeEnd: 0 }), true);
});

test("a scroll is a title and a body, and an old running head still parses", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /id="running-head"/);
  assert.doesNotMatch(html, /Running head/);
  assert.doesNotMatch(html, /id="open-left-head"/);
  const kept = canonicalize(
    '{"blocks":[],"pageCount":8,"runningHead":"Night","thicknessMm":0.1,"title":"River","version":1}',
  );
  assert.ok(kept);
  assert.match(kept.canonical, /"runningHead":"Night"/);
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.doesNotMatch(main, /"running-head"/);
});
