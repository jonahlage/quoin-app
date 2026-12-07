/**
 * The drafts the shelf should show. Locked rows stay off the rack.
 */
export function visibleDrafts<T extends { locked: boolean }>(rows: T[]): T[] {
  return rows.filter((row) => !row.locked);
}
