import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

/**
 * Notices and errors use a fading toast at the top, and old say() lines for shelf and raven are gone.
 */
test("an error toast fades and then leaves the screen", () => {
  const fail = main.slice(main.indexOf("function fail"), main.indexOf("function isRecord"));
  const notice = main.slice(main.indexOf("function notice"), main.indexOf("function fail"));
  assert.match(fail, /clearToast/);
  assert.match(notice, /is-notice/);
  assert.match(notice, /clearToast/);
  assert.match(main, /notice\(openedScrollNotice\(/);
  assert.doesNotMatch(main, /A new scroll is ready/);
  assert.doesNotMatch(main, /say\(openedScrollNotice\(/);
  assert.match(main, /notice\(deliveryNotice/);
  // These lines used to stay on screen; they must now fade as notices.
  assert.doesNotMatch(main, /say\("The raven is carrying it to them\."\)/);
  assert.doesNotMatch(main, /say\("With the raven/);
  assert.doesNotMatch(main, /say\("On its way/);
  assert.doesNotMatch(main, /say\("Move it to the shelf/);
  assert.doesNotMatch(main, /say\("Choose a cubby\."\)/);
  assert.match(css, /@keyframes toast-leave/);
  assert.match(css, /opacity: 0/);
  assert.match(css, /\.toast\.is-notice[\s\S]*toast-leave/);
  const toast = css.slice(css.indexOf(".toast {"), css.indexOf(".toast:empty"));
  // The toast sits under the top tools and does not catch clicks.
  assert.match(toast, /top:\s*64px/);
  assert.doesNotMatch(toast, /bottom:\s*72px/);
  assert.match(toast, /pointer-events:\s*none/);
});
