// Browser storage a sign-out drops, besides the HttpOnly cookies quoin_desk and quoin_session
// and the IndexedDB database quoin-vault (identity store records self, active, and each public id).
export const SHELF_KEY_PREFIX = "quoin-shelf:";
export const ARRIVAL_KEY_PREFIX = "quoin-arrival:";

/**
 * The shelf and arrival keys a sign-out should drop from browser storage. The
 * session cookies and the vault database are cleared on their own.
 */
export function sessionKeysToClear(keys: Iterable<string>): string[] {
  return [...keys].filter((key) => key.startsWith(SHELF_KEY_PREFIX) || key.startsWith(ARRIVAL_KEY_PREFIX));
}
