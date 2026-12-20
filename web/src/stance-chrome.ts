const ON_TABLE = new Set(["coin", "mug", "raven", "scroll", "blank"]);

/**
 * True when a click at the table should be ignored.
 *
 * `kind` is the thing under the pointer. Returns true when that thing is not
 * handled from the table. From the table the handled things are the coin, the
 * mug, the raven, the scroll, and a blank page. The shelf, the porch, and the
 * door are not clickable from here. Does not handle the click.
 */
export function tableIgnores(kind: string): boolean {
  return !ON_TABLE.has(kind);
}

/**
 * Stance walks the pointer may start from this view.
 *
 * `place` is the current stance. Returns whether the shelf, the table, and the
 * patio walks are offered. Only the interior stand offers them. The front door
 * is never one of them. Does not start a walk.
 */
export function insideWalks(place: string): { shelf: boolean; table: boolean; patio: boolean } {
  if (place !== "start") {
    return { shelf: false, table: false, patio: false };
  }

  return { shelf: true, table: true, patio: true };
}

/**
 * True when the back control should stay hidden.
 *
 * `place` is the current stance and `choosing` is whether a choice panel is
 * open. Returns true when Back should hide. The night gate always hides it.
 * Elsewhere it shows while a choice is open, and it also shows on the shelf,
 * the table, the porch, and the open page. Does not change the control.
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
