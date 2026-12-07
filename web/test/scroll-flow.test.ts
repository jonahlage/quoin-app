import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "index.html"), "utf8");

function slice(from: string, to: string): string {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return html.slice(start, end);
}

test("writing a scroll offers seal and delete", () => {
  const editor = slice('id="editor"', 'id="friends-panel"');
  assert.match(editor, /id="seal"[^>]*>Seal</);
  assert.match(editor, /id="delete-scroll"[^>]*>Delete</);
  assert.match(editor, /id="save"[^>]*hidden/);
  assert.match(editor, /id="to-desk"[^>]*hidden/);
});

test("after a seal the scroll can be named, shelved, or sent by raven", () => {
  assert.match(html, /id="name-panel"/);
  assert.match(html, /id="name-keep"[^>]*>Save</);
  assert.doesNotMatch(html, /Keep this name/);
  assert.match(html, /id="move-shelf"[^>]*>Move to shelf</);
  assert.match(html, /id="send-raven"[^>]*>Send by raven</);
});

test("a raven arrival sits above an open panel", () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "style.css"), "utf8");
  const arrival = css.match(/\.hall-arrival \{[^}]*z-index:\s*(\d+)/);
  const panel = css.match(/\.pop-panel:not\(\[hidden\]\) \{[^}]*z-index:\s*(\d+)/);
  assert.ok(arrival && panel);
  assert.ok(Number(arrival[1]) > Number(panel[1]));
});

test("the raven send offers read only and allow additions, and a friend id", () => {
  const panel = slice('id="send-panel"', 'id="proof-form"');
  assert.match(panel, /Read only/);
  assert.match(panel, /Allow additions/);
  assert.match(panel, /id="send-friend-id"/);
  assert.match(panel, /Add by id/);
  assert.equal(panel.includes("Edit fully"), false);
  assert.equal(panel.includes('value="edit"'), false);
});
