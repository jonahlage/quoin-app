// A delivery stays closed while this cabin still has a scroll on the table.

/**
 * A delivery stays closed while a scroll is already on the table.
 *
 * `tableOccupied` is whether a scroll is sitting on the table. Returns true
 * when the new delivery must wait. The cabin reads one at a time, so the new
 * one waits until that scroll is saved and stored. Does not open the letter.
 */
export function arrivalBlocked(tableOccupied: boolean): boolean {
  return tableOccupied;
}

/**
 * The notice shown when a delivery is waiting on the scroll still sitting on
 * the table.
 *
 * Takes no parameters. Returns the notice text. Does not show it.
 */
export function arrivalBlockedNotice(): string {
  return "Save and store the scroll on the table before you read this one.";
}
