import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const program = readFileSync(new URL("../../api/Program.cs", import.meta.url), "utf8");
const vite = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");

/**
 * Every API route root is forwarded by the Vite dev proxy, including identity and keys.
 */
test("every API route is forwarded by the Vite dev proxy", () => {
  const routes = [...program.matchAll(/app\.Map(?:Get|Post|Put|Delete)\(\s*"([^"]+)"/g)].map((match) => match[1]);
  assert.ok(routes.length >= 10, "expected the API route table");

  // Proxy keys are path roots such as /drafts, not the full route with ids.
  const roots = new Set(routes.map((route) => "/" + route.split("/").filter((part) => part.length > 0)[0]));
  const proxied = new Set([...vite.matchAll(/["'](\/[^"']+)["']\s*:/g)].map((match) => match[1]));

  for (const root of roots) {
    assert.ok(proxied.has(root), root + " is missing from web/vite.config.ts proxy");
  }

  assert.ok(proxied.has("/identity"));
  assert.ok(proxied.has("/keys"));
});
