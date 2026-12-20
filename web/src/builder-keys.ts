export const KEYS_SHEET_STORAGE = "quoin-builder-keys-sheet";

/** One row of the keys sheet: the keys to press, and what they do in the builder. */
export type KeyBinding = {
  keys: string;
  does: string;
};

export const BUILDER_KEY_BINDINGS: readonly KeyBinding[] = [
  { keys: "V", does: "Walk, or go back to building" },
  { keys: "G", does: "Fly while building" },
  { keys: "Space", does: "Rise" },
  { keys: "C", does: "Sink" },
  { keys: "W A S D", does: "Walk or move" },
  { keys: "F", does: "Look at the selection or the cabin" },
  { keys: "1", does: "Move" },
  { keys: "2", does: "Rotate" },
  { keys: "3", does: "Scale" },
  { keys: "R", does: "Turn" },
  { keys: "H", does: "Show or hide the grid" },
  { keys: "T", does: "Cycle snap: full, half, quarter, off" },
  { keys: "N", does: "Night sky" },
  { keys: "Delete or Backspace", does: "Remove the selection or the cabin" },
  { keys: "Ctrl+C", does: "Copy the selection" },
  { keys: "Ctrl+V", does: "Paste" },
  { keys: "Ctrl+D", does: "Duplicate" },
  { keys: "Click a tile", does: "Pick it. The next click places one" },
  { keys: "Click empty ground", does: "Clear the selection" },
  { keys: "Click a placed build", does: "Select it" },
  { keys: "Shift-click", does: "Select more" },
  { keys: "Shift", does: "Drag a move arrow freely" },
  { keys: "Ctrl+Z", does: "Undo" },
  { keys: "Ctrl+Y or Ctrl+Shift+Z", does: "Redo" },
  { keys: "?", does: "Collapse or expand this list" },
  { keys: "Escape", does: "Un-pick a tile, or collapse this list" },
];

/**
 * Decide whether the keys sheet should start open.
 *
 * `stored` is the value this browser saved, or null when nothing was saved.
 * Returns true unless that value is exactly `closed`. A missing value counts
 * as open. Does not read or write storage.
 */
export function keysSheetOpen(stored: string | null): boolean {
  return stored !== "closed";
}

/**
 * The storage value for the keys sheet.
 *
 * `open` is whether the sheet should stay open on the next visit. Returns
 * `open` or `closed`. Does not write storage.
 */
export function keysSheetValue(open: boolean): string {
  return open ? "open" : "closed";
}

/**
 * The line after H shows or hides the grid.
 *
 * `shown` is true when the grid just came on. Returns the note that replaces
 * the last one. The grid starts hidden, so the first press needs to say it
 * came on. Does not change the grid.
 */
export function gridLine(shown: boolean): string {
  return shown ? "Grid shown." : "Grid hidden.";
}
