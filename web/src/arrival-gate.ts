// A delivery stays closed while this cabin still has a scroll on the table.

/**
 * A delivery stays closed while a scroll is already on the table. The cabin
 * reads one at a time, so the new one waits until that scroll is saved and
 * stored.
 */
export function arrivalBlocked(tableOccupied: boolean): boolean {
  return tableOccupied;
}

/**
 * The notice shown when a delivery is waiting on the scroll still sitting on the
 * table.
 */
export function arrivalBlockedNotice(): string {
  return "Save and store the scroll on the table before you read this one.";
}
