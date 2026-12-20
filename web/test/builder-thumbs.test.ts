import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const script = readFileSync(new URL("../src/builder.ts", import.meta.url), "utf8");
const thumbs = readFileSync(new URL("../src/builder-thumbs.ts", import.meta.url), "utf8");

/**
 * Each tray button paints a picture of its piece, and the model pack loads only when a picture is needed.
 */
test("each tray button has a picture of the piece", () => {
  assert.match(script, /createElement\("img"\)/);
  assert.match(script, /builder-thumb/);
  assert.match(script, /paintTrayThumbs/);
  assert.match(thumbs, /toDataURL/);
  // Node tests have no document, so the thumb painter must not assume a browser.
  assert.match(thumbs, /typeof document === "undefined"/);
  assert.doesNotMatch(thumbs, /^import\s[^;]*builder-models/m);
  assert.match(thumbs, /import\("\.\/builder-models\.ts"\)/);
});
