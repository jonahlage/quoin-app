const ON_TABLE = new Set(["coin", "mug", "raven", "scroll", "blank"]);

/**
 * True when a click at the table should be ignored. From the table the handled
 * things are the coin, the mug, the raven, the scroll, and a blank page. The
 * shelf, the porch, and the door are not clickable from here.
 */
export function tableIgnores(kind: string): boolean {
  return !ON_TABLE.has(kind);
}

/**
 * True when the back control should stay hidden. The night gate always hides it.
 * Elsewhere it shows while a choice is open, and it also shows on the shelf, the
 * table, the porch, and the open page.
 */
export function hideBack(place: string, choosing: boolean): boolean {
  if (place === "gate") {
    return true;
  }

  if (choosing) {
    return false;
  }

  return place !== "page" && place !== "shelf" && place !== "window" && place !== "table";
}
