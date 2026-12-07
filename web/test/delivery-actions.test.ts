import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { holdActions } from "../src/delivery-actions.ts";

test("a read-only delivery can be stored or deleted, and has no fonts", () => {
  assert.deepEqual(holdActions({ permission: "read", owner: false, edited: false, inCabin: true }), {
    store: true,
    delete: true,
    edit: false,
    fonts: false,
    sendBack: false,
  });
});

test("an editable delivery is stored or edited, and sends back only after an edit", () => {
  assert.deepEqual(holdActions({ permission: "append", owner: false, edited: false, inCabin: true }), {
    store: true,
    delete: false,
    edit: true,
    fonts: true,
    sendBack: false,
  });
  assert.equal(holdActions({ permission: "edit", owner: false, edited: true, inCabin: true }).sendBack, true);
});

test("only the owner can delete their scroll, and only while it is in their cabin", () => {
  assert.equal(holdActions({ permission: "read", owner: true, edited: false, inCabin: true }).delete, true);
  assert.equal(holdActions({ permission: "append", owner: true, edited: false, inCabin: false }).delete, false);
  assert.equal(holdActions({ permission: "read", owner: false, edited: false, inCabin: false }).delete, false);
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  assert.match(main, /placeSealed\(/);
  assert.match(main, /onBreakSeal/);
  assert.match(hall, /sealKnife/);
  const arrive = hall.slice(hall.indexOf("function applyArrive"), hall.indexOf("function takeScroll"));
  assert.doesNotMatch(arrive, /scene\.attach\(parcel\)/);
  assert.match(arrive, /hideParcel\(\)/);
  const writing = hall.slice(hall.indexOf("function setWriting"), hall.indexOf("function setInk"));
  assert.match(writing, /!openScroll\.sealed && !deliveryWaiting/);
  assert.match(main, /holdActions\(/);
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(css, /body\[data-scroll="1"\] \.chrome \[data-when="scroll"\]:not\(\[hidden\]\)[\s\S]*display:\s*inline-flex/);
});
