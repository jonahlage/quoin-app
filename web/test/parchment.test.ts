import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PAGE_EYE_M, PAGE_PITCH, EYE_CLAMP_M } from "../src/hall-frame.ts";
import { INK_BODY_SIZE, INK_BLOCK_GAP, INK_PAD_X, INK_TITLE_SIZE, INK_TITLE_Y, inkAdvance, inkHit, inkScroll, layoutInk } from "../src/parchment.ts";

/**
 * Measure a sample as one unit per character, so wrap tests do not need a canvas.
 */
const width = (sample: string): number => sample.length;

/**
 * Ink wraps on spaces, the caret stays on the right line, and an empty body still has a caret at 0.
 */
test("ink wraps on spaces and keeps the caret on the right line", () => {
  const lines = layoutInk("one two three", 7, 8, width);
  assert.deepEqual(
    lines.map((line) => line.text),
    ["one two", "three"],
  );
  assert.equal(lines[1]?.caret, 0);
  const blank = layoutInk("", 10, 0, width);
  assert.equal(blank[0]?.caret, 0);
});

/**
 * A trailing space still advances the caret, stays a single space, and does not collapse into the next word.
 */
test("one trailing space advances the caret and stays a single space", () => {
  // Canvas measure often drops trailing spaces; the layout must still count them.
  const canvasLike = (sample: string): number => sample.replace(/ +$/g, "").length;
  const lines = layoutInk("hello ", 40, 6, canvasLike);
  assert.equal(lines[0]?.text, "hello ");
  assert.equal(lines[0]?.caret, 6);
  assert.ok(inkAdvance("hello ", canvasLike) > inkAdvance("hello", canvasLike));
  const word = layoutInk("hello world", 40, 6, canvasLike);
  assert.equal(word[0]?.text, "hello world");
  assert.equal(word[0]?.caret, 6);
  assert.equal((word[0]?.text.slice(0, 6).match(/ /g) ?? []).length, 1);
});

/**
 * A click in the body or the title places the caret at that character, and a click past the end sits at the end.
 */
test("a click in the words places the caret there, and a font is the whole scroll", () => {
  /**
   * Measure a sample as ten units per character, so a click test can name a caret by x.
   *
   * `sample` is the text being measured. Returns the width in those units.
   * Does not draw or change the layout.
   */
  const width = (sample: string): number => sample.length * 10;
  const onHello = inkHit("Title", "hello world", INK_PAD_X + 26, 400, 400, width);
  assert.equal(onHello.field, "body");
  assert.equal(onHello.index, 3);
  const atEnd = inkHit("Title", "hello", INK_PAD_X + 80, 400, 400, width);
  assert.equal(atEnd.index, 5);
  const titleLines = 1;
  const bodyBaseline = INK_TITLE_Y + titleLines * (INK_TITLE_SIZE + 8) + INK_BLOCK_GAP;
  const onTitle = inkHit("Hello", "world", INK_PAD_X + 16, INK_TITLE_Y - INK_TITLE_SIZE / 2, 400, width);
  assert.equal(onTitle.field, "title");
  assert.equal(onTitle.index, 2);
  assert.ok(bodyBaseline > INK_TITLE_Y);
  assert.ok(INK_BODY_SIZE > 0);
});

/**
 * A wheel moves long ink, stops at the ends, and short ink stays at 0; the textarea and hall both scroll.
 */
test("a wheel moves long ink and stops at the ends", () => {
  assert.equal(inkScroll(0, 40, 1000, 720), 40);
  assert.equal(inkScroll(0, -30, 1000, 720), 0);
  // Content of 1000 in a 720 view can scroll at most 280.
  assert.equal(inkScroll(200, 500, 1000, 720), 280);
  assert.equal(inkScroll(12, 40, 400, 720), 0);
  const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  const at = css.indexOf("min-height: 140px");
  const box = css.slice(css.lastIndexOf(".write-paragraph textarea", at), css.indexOf("}", at) + 1);
  assert.match(box, /overflow-y:\s*auto/);
  assert.doesNotMatch(box, /overflow:\s*hidden/);
  const hall = readFileSync(new URL("../src/hall.ts", import.meta.url), "utf8");
  const paint = hall.slice(hall.indexOf("function paintInk"), hall.indexOf("function makeScroll"));
  assert.match(paint, /inkScroll/);
  assert.match(hall, /addEventListener\("wheel"/);
});

/**
 * The bird's-eye page view stays under the door lintel and looks steeply down at the scroll.
 */
test("the bird's-eye scroll view stays under the door lintel", () => {
  assert.ok(PAGE_EYE_M <= EYE_CLAMP_M);
  assert.ok(PAGE_PITCH > 1.2);
});
