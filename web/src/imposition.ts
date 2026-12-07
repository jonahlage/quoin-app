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
 * The printer spreads for a booklet of 4, 8, or 16 pages. Each sheet carries the
 * four pages that sit together once the stack is folded and bound.
 */
export function sheetsFor(pageCount: number): SheetSpread[] {
  if (pageCount !== 4 && pageCount !== 8 && pageCount !== 16) {
    throw new Error("page count must be 4, 8, or 16");
  }

  const sheets: SheetSpread[] = [];
  const count = pageCount / 4;
  for (let s = 0; s < count; s++) {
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
 * outside it still lines up. Sheet 0 is the outer sheet and does not move.
 */
export function shiftMm(sheet: number, thicknessMm: number): number {
  return sheet * thicknessMm;
}
