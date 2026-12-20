// Lines of ink on the flat part of a scroll. Width is in the same units as
// measure (pixels, or characters when measure returns a length).

/**
 * One wrapped line of ink: its text, the caret column when the caret is on this
 * line, and the index in the source text where the line starts.
 */
export type InkLine = {
  text: string;
  caret: number | null;
  start: number;
};

export const INK_PAD_X = 40;
export const INK_TITLE_Y = 72;
export const INK_TITLE_SIZE = 40;
export const INK_BODY_SIZE = 28;
export const INK_LINE_GAP = 8;
export const INK_BLOCK_GAP = 28;

/**
 * Where a hit landed on the page: the title or the body, and the character index
 * in that field.
 */
export type InkSpot = {
  field: "title" | "body";
  index: number;
};

/**
 * The width of a run of text, counting spaces at the end.
 *
 * `sample` is the text and `measure` returns the width of a string. Returns the
 * advance, including trailing spaces. Canvas measureText drops trailing spaces,
 * which would leave a caret after a space sitting on the previous letter. Does
 * not draw.
 */
export function inkAdvance(sample: string, measure: (sample: string) => number): number {
  let end = sample.length;
  while (end > 0 && sample[end - 1] === " ") {
    end -= 1;
  }

  const spaces = sample.length - end;
  if (spaces === 0) {
    return measure(sample);
  }

  // Width of one space from "n n" minus "nn". If that comes back as zero, fall
  // back to a fraction of the letter n so a caret still moves.
  const gap = measure("n n") - measure("nn");
  const space = gap > 0 ? gap : Math.max(measure("n") * 0.34, 0.01);
  return measure(sample.slice(0, end)) + spaces * space;
}

/**
 * The scroll offset after a wheel.
 *
 * `offset` is the current offset, `delta` is the wheel movement, `contentHeight`
 * is the ink height, and `viewHeight` is the visible sheet. Returns the next
 * offset. A positive delta moves toward the end of the text. Text that fits in
 * the view stays at 0, and the motion stops at either end. Does not draw.
 */
export function inkScroll(offset: number, delta: number, contentHeight: number, viewHeight: number): number {
  const limit = Math.max(0, contentHeight - viewHeight);
  const next = offset + delta;
  if (next < 0) {
    return 0;
  }

  if (next > limit) {
    return limit;
  }

  return next;
}

/**
 * Shift the window so the line the caret is on stays inside the sheet, then
 * stop at the same ends a wheel would.
 *
 * `offset` is the current offset, `lineTop` and `lineBottom` are the caret
 * line, `viewHeight` is the visible sheet, and `contentHeight` is the ink
 * height. Returns the next offset. Does not draw.
 */
export function inkReveal(
  offset: number,
  lineTop: number,
  lineBottom: number,
  viewHeight: number,
  contentHeight: number,
): number {
  let next = offset;
  if (lineTop < next) {
    next = lineTop;
  }

  if (lineBottom > next + viewHeight) {
    next = lineBottom - viewHeight;
  }

  return inkScroll(next, 0, contentHeight, viewHeight);
}

/**
 * Wrap text into lines that fit the width, and note which line holds the caret.
 *
 * `text` is the source, `maxWidth` is the wrap width, `caret` is the caret
 * index or null, and `measure` returns the width of a string. Returns the
 * wrapped lines. A newline forces a break. A space at the end of the text
 * stays on the line, so the next key does not insert a second space. Empty
 * text still returns one empty line. Does not draw.
 */
export function layoutInk(
  text: string,
  maxWidth: number,
  caret: number | null,
  measure: (sample: string) => number,
): InkLine[] {
  const lines: InkLine[] = [];
  let line = "";
  let lineStart = 0;
  let index = 0;

  /**
   * Close the line in progress and record the caret when it falls on this line.
   *
   * `includeEnd` is true on the final line, so a caret at the very end still
   * belongs to that line. Returns nothing. Pushes the line and starts the next
   * one at the current index.
   */
  const push = (includeEnd: boolean): void => {
    let mark: number | null = null;
    const end = includeEnd ? index : index;
    if (caret !== null && caret >= lineStart && (includeEnd ? caret <= end : caret < end)) {
      mark = Math.min(line.length, Math.max(0, caret - lineStart));
    }

    lines.push({ text: line, caret: mark, start: lineStart });
    line = "";
    lineStart = index;
  };

  while (index < text.length) {
    if (text[index] === "\n") {
      push(false);
      index += 1;
      lineStart = index;
      continue;
    }

    let end = index;
    while (end < text.length && text[end] !== " " && text[end] !== "\n") {
      end += 1;
    }

    const word = text.slice(index, end);
    const gap = line.length > 0 ? " " : "";
    if (line.length > 0 && measure(line + gap + word) > maxWidth) {
      push(false);
    }

    if (line.length > 0) {
      line += " ";
    }

    line += word;
    index = end;
    if (text[index] === " ") {
      // A space at the end of the text is part of the line. Swallowing it left the
      // caret on the last letter, so the next press added a second space.
      if (index + 1 >= text.length) {
        line += " ";
      }
      index += 1;
    }
  }

  push(true);
  return lines.length > 0 ? lines : [{ text: "", caret: caret === 0 ? 0 : null, start: 0 }];
}

/**
 * The distance from one baseline down to the next, including the gap between
 * lines.
 *
 * `size` is the type size. Returns that size plus INK_LINE_GAP. Does not draw.
 */
function lineStep(size: number): number {
  return size + INK_LINE_GAP;
}

/**
 * The character index nearest to a point along a line, counted from where that
 * line starts in the source text.
 *
 * `line` is the wrapped line, `lineStart` is its source index, `localX` is the
 * point measured from the start of the line, and `measure` returns widths.
 * Returns the source index. A point left of the line, or an empty line, returns
 * lineStart. Does not draw.
 */
function indexOnLine(line: string, lineStart: number, localX: number, measure: (sample: string) => number): number {
  if (line.length === 0 || localX <= 0) {
    return lineStart;
  }

  let previous = 0;
  for (let i = 1; i <= line.length; i += 1) {
    const advance = inkAdvance(line.slice(0, i), measure);
    if (localX <= advance) {
      const nearer = localX - previous <= advance - localX ? i - 1 : i;
      return lineStart + nearer;
    }

    previous = advance;
  }

  return lineStart + line.length;
}

/**
 * The character a point hits inside one block.
 *
 * `text` is the field, `field` is title or body, `x` and `y` are the canvas
 * point, `baseline` is the first line's baseline, `size` is the type size,
 * `maxWidth` is the wrap width, and `measure` returns widths. Returns the
 * field and character index. The lines are wrapped the same way they are
 * drawn, and the hit is measured in from the left ink pad. Does not draw.
 */
function spotInBlock(
  text: string,
  field: "title" | "body",
  x: number,
  y: number,
  baseline: number,
  size: number,
  maxWidth: number,
  measure: (sample: string) => number,
): InkSpot {
  const lines = layoutInk(text, maxWidth, null, measure);
  let chosen = lines[0] ?? { text: "", caret: null, start: 0 };
  for (let i = 0; i < lines.length; i += 1) {
    const lineBaseline = baseline + i * lineStep(size);
    if (y >= lineBaseline - size) {
      chosen = lines[i] ?? chosen;
    }
  }

  return {
    field,
    index: indexOnLine(chosen.text, chosen.start, x - INK_PAD_X, measure),
  };
}

/**
 * The field and character under a canvas point.
 *
 * `title` and `body` are the two fields, `x` and `y` are the canvas point,
 * `maxWidth` is the wrap width, `measure` is the body measure, and
 * `titleMeasure` is the title measure, defaulting to `measure`. Returns the
 * hit. The origin is the top left, matching paintInk, with the title block
 * above the body. Does not move the caret.
 */
export function inkHit(
  title: string,
  body: string,
  x: number,
  y: number,
  maxWidth: number,
  measure: (sample: string) => number,
  titleMeasure: (sample: string) => number = measure,
): InkSpot {
  const titleLines = layoutInk(title, maxWidth, null, titleMeasure);
  const titleBottom = INK_TITLE_Y + titleLines.length * lineStep(INK_TITLE_SIZE);
  const bodyBaseline = titleBottom + INK_BLOCK_GAP;
  if (y < bodyBaseline - INK_BODY_SIZE) {
    return spotInBlock(title, "title", x, y, INK_TITLE_Y, INK_TITLE_SIZE, maxWidth, titleMeasure);
  }

  return spotInBlock(body, "body", x, y, bodyBaseline, INK_BODY_SIZE, maxWidth, measure);
}
