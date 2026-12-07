import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { builderOpen } from "../src/builder-gate.ts";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const vite = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");

test("the cabin page does not offer the builder", () => {
  assert.doesNotMatch(html, /builder/i);
  assert.doesNotMatch(main, /builder/i);
  assert.doesNotMatch(html, /href=["'][^"']*builder/);
});

test("the builder opens only in dev on its own path", () => {
  assert.equal(builderOpen({ dev: true, pathname: "/builder" }), true);
  assert.equal(builderOpen({ dev: true, pathname: "/builder/" }), true);
  assert.equal(builderOpen({ dev: true, pathname: "/builder.html" }), true);
  assert.equal(builderOpen({ dev: false, pathname: "/builder" }), false);
  assert.equal(builderOpen({ dev: true, pathname: "/" }), false);
  assert.equal(builderOpen({ dev: true, pathname: "/builder/extra" }), false);
  assert.equal(builderOpen({ dev: true, pathname: "/cabin" }), false);
});

test("the builder page is served by the dev server and left out of the cabin build", () => {
  assert.match(vite, /apply:\s*"serve"/);
  assert.match(vite, /\/builder/);
  assert.match(vite, /index\.html/);
  assert.doesNotMatch(vite, /input:[\s\S]*builder\.html/);
});
