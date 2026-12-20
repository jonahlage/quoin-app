export const TRAY_STORAGE = "quoin-builder-tray";

/**
 * Decide whether the pieces tray should start open.
 *
 * `stored` is the value this browser saved, or null when nothing was saved.
 * Returns true unless that value is exactly `closed`. A missing or unknown
 * value counts as open. Does not read or write storage.
 */
export function trayOpen(stored: string | null): boolean {
  return stored !== "closed";
}

/**
 * The storage value for the pieces tray.
 *
 * `open` is whether the tray should stay open on the next visit. Returns
 * `open` or `closed`. Does not write storage.
 */
export function trayValue(open: boolean): string {
  return open ? "open" : "closed";
}

/**
 * The line after the piece tray is hidden or shown.
 *
 * `hidden` is true when the tray just closed. Returns the note that replaces
 * the last one, so Hide pieces and Show pieces are named in words. Does not
 * change the tray.
 */
export function trayLine(hidden: boolean): string {
  return hidden ? "Tray hidden." : "Tray shown.";
}
