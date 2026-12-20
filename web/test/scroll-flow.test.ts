import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"), "utf8");

/**
 * Cut a slice of the page between two markers, and fail if either marker is missing.
 */
function slice(from: string, to: string): string {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return html.slice(start, end);
}

/**
 * Writing a scroll offers Seal and Delete, hides the old save and desk buttons, and has no send-link controls.
 */
test("writing a scroll offers seal and delete", () => {
  const editor = slice('id="editor"', 'id="friends-panel"');
  assert.match(editor, /id="seal"[^>]*>Seal</);
  assert.match(editor, /id="delete-scroll"[^>]*>Delete</);
  assert.match(editor, /id="save"[^>]*hidden/);
  assert.match(editor, /id="to-desk"[^>]*hidden/);
  assert.doesNotMatch(html, /id="send-friend"/);
  assert.doesNotMatch(html, /id="revoke"/);
  assert.doesNotMatch(html, /id="copy-proof"/);
  assert.doesNotMatch(html, />Disable link</);
  assert.doesNotMatch(html, />Copy link</);
});

/**
 * After a seal the scroll can be named, moved to the shelf, or sent by raven.
 */
test("after a seal the scroll can be named, shelved, or sent by raven", () => {
  assert.match(html, /id="name-panel"/);
  assert.match(html, /id="name-keep"[^>]*>Save</);
  assert.doesNotMatch(html, /Keep this name/);
  assert.match(html, /id="move-shelf"[^>]*>Move to shelf</);
  assert.match(html, /id="send-raven"[^>]*>Send by raven</);
});

/**
 * A raven arrival sits above an open panel so the delivery stays visible.
 */
test("a raven arrival sits above an open panel", () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "style.css"), "utf8");
  const arrival = css.match(/\.hall-arrival \{[^}]*z-index:\s*(\d+)/);
  const panel = css.match(/\.pop-panel:not\(\[hidden\]\) \{[^}]*z-index:\s*(\d+)/);
  assert.ok(arrival && panel);
  // A lower arrival z-index would hide the raven notice behind the panel.
  assert.ok(Number(arrival[1]) > Number(panel[1]));
});

/**
 * The raven send offers read only and allow additions, plus a friend id, and not full edit.
 */
test("the raven send offers read only and allow additions, and a friend id", () => {
  const panel = slice('id="send-panel"', 'id="proof-form"');
  assert.match(panel, /Read only/);
  assert.match(panel, /Allow additions/);
  assert.match(panel, /id="send-friend-id"/);
  assert.match(panel, /Add by id/);
  assert.equal(panel.includes("Edit fully"), false);
  assert.equal(panel.includes('value="edit"'), false);
});
