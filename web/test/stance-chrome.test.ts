import assert from "node:assert/strict";
import { test } from "node:test";
import { hideBack, tableIgnores } from "../src/stance-chrome.ts";

test("Back is hidden at the gate and the interior stand", () => {
  assert.equal(hideBack("gate", false), true);
  assert.equal(hideBack("start", false), true);
});

test("Back is shown on the shelf, the table, the porch, and the page", () => {
  assert.equal(hideBack("shelf", false), false);
  assert.equal(hideBack("table", false), false);
  assert.equal(hideBack("window", false), false);
  assert.equal(hideBack("page", false), false);
});

test("the table only accepts what is on the table", () => {
  assert.equal(tableIgnores("shelf"), true);
  assert.equal(tableIgnores("window"), true);
  assert.equal(tableIgnores("door"), true);
  assert.equal(tableIgnores("table"), true);
  assert.equal(tableIgnores("coin"), false);
  assert.equal(tableIgnores("mug"), false);
  assert.equal(tableIgnores("raven"), false);
  assert.equal(tableIgnores("scroll"), false);
  assert.equal(tableIgnores("blank"), false);
});

test("choosing a cubby keeps Back, including on the table", () => {
  assert.equal(hideBack("table", true), false);
  assert.equal(hideBack("shelf", true), false);
  assert.equal(hideBack("gate", true), true);
});
