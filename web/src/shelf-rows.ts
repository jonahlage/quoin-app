/**
 * The drafts the shelf should show. Locked rows stay off the rack.
 *
 * `rows` is the drafts, each with a locked flag. Returns only the unlocked
 * rows, in the same order. Does not draw the shelf.
 */
export function visibleDrafts<T extends { locked: boolean }>(rows: T[]): T[] {
  return rows.filter((row) => !row.locked);
}
