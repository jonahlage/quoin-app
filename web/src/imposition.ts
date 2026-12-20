/**
 * The two page numbers that share one side of a printed sheet, left and right.
 */
export type PagePair = {
  left: number;
  right: number;
};

/**
 * One sheet of a signature: which physical sheet it is, and which page pairs
 * land on the front and the back.
 */
export type SheetSpread = {
  sheet: number;
  front: PagePair;
  back: PagePair;
};

/**
 * The printer spreads for a booklet of 4, 8, or 16 pages.
 *
 * `pageCount` is the booklet size. Returns one spread per sheet. Each sheet
 * carries the four pages that sit together once the stack is folded and bound.
 * Throws when the page count is anything else. Does not draw the pages.
 */
export function sheetsFor(pageCount: number): SheetSpread[] {
  if (pageCount !== 4 && pageCount !== 8 && pageCount !== 16) {
    throw new Error("page count must be 4, 8, or 16");
  }

  const sheets: SheetSpread[] = [];
  const count = pageCount / 4;
  for (let s = 0; s < count; s++) {
    // Outer sheet holds the first and last pages. Each inner sheet steps two
    // pages in from both ends, which is how a folded signature is numbered.
    sheets.push({
      sheet: s,
      front: { left: pageCount - 2 * s, right: 1 + 2 * s },
      back: { left: 2 + 2 * s, right: pageCount - 1 - 2 * s },
    });
  }

  return sheets;
}

/**
 * Millimetres to shift a sheet toward the gutter so the thickness of the sheets
 * outside it still lines up.
 *
 * `sheet` is the sheet index, with 0 as the outer sheet, and `thicknessMm` is
 * the paper thickness. Returns the shift. Sheet 0 does not move. Does not
 * apply the shift to a drawing.
 */
export function shiftMm(sheet: number, thicknessMm: number): number {
  return sheet * thicknessMm;
}
