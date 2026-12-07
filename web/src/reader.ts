/**
 * Which face of a press sheet is up.
 */
export type PressSide = "front" | "back";

/**
 * A press sheet, and which side of it is showing.
 */
export type PressPlace = {
  sheet: number;
  side: PressSide;
};

/**
 * A booklet opened for reading, still remembering the press sheet and side it
 * was folded from.
 */
export type Folded = {
  page: number;
  press: PressPlace;
};

/**
 * Require a booklet of 4, 8, or 16 pages, and throw for any other count.
 */
function requirePageCount(pageCount: number): void {
  if (pageCount !== 4 && pageCount !== 8 && pageCount !== 16) {
    throw new Error("page count must be 4, 8, or 16");
  }
}

/**
 * The pages of the bound booklet in the order a reader turns them, from 1
 * through the last page. Imposition order belongs to the press layout.
 */
export function readingOrder(pageCount: number): number[] {
  requirePageCount(pageCount);
  const pages: number[] = [];
  for (let page = 1; page <= pageCount; page++) {
    pages.push(page);
  }

  return pages;
}

/**
 * Bring a page number into the booklet. A value that is not a finite number
 * opens on page 1.
 */
export function clampPage(page: number, pageCount: number): number {
  const pages = readingOrder(pageCount);
  const safe = Number.isFinite(page) ? page : 1;
  const index = Math.min(Math.max(safe, 1), pages.length) - 1;
  return pages[index];
}

/**
 * The next page in reading order, staying on the last page once the booklet
 * ends.
 */
export function nextPage(page: number, pageCount: number): number {
  const pages = readingOrder(pageCount);
  const index = pages.indexOf(clampPage(page, pageCount));
  return pages[Math.min(index + 1, pages.length - 1)];
}

/**
 * The previous page in reading order, staying on the first page at the start of
 * the booklet.
 */
export function previousPage(page: number, pageCount: number): number {
  const pages = readingOrder(pageCount);
  const index = pages.indexOf(clampPage(page, pageCount));
  return pages[Math.max(index - 1, 0)];
}

/**
 * The sheet shift used while reading. Creep is compensated on the press, and
 * every sheet in the bound reader stays at a shift of zero.
 */
export function readerShiftMm(sheet: number): number {
  if (!Number.isFinite(sheet)) {
    return 0;
  }

  return 0;
}

/**
 * Fold a press sheet into the reader. The sheet and side are kept, and the
 * reader opens on page 1.
 */
export function foldPress(place: PressPlace): Folded {
  return {
    page: 1,
    press: {
      sheet: place.sheet,
      side: place.side,
    },
  };
}

/**
 * The press sheet and side a folded reader still remembers.
 */
export function unfoldPress(folded: Folded): PressPlace {
  return {
    sheet: folded.press.sheet,
    side: folded.press.side,
  };
}
