export const testFriendNote = "Test friend";

/**
 * A friend row the test cabin can be merged into: an id, a label, and a note.
 */
export type ListedFriend = {
  id: string;
  label: string;
  note: string;
};

/**
 * The dev-only cabin that can stand in as someone to send a scroll to.
 */
export type TestCabin = {
  id: string;
};

/**
 * True in the Vite dev shortcut. A production build treats this as false and
 * strips the call, so the test friend never appears there.
 */
export function testFriendEnabled(): boolean {
  return import.meta.env.DEV;
}

/**
 * Fetch the test cabin's public id from the dev server. Outside dev, or when the
 * response names no id, there is no test friend.
 */
export async function loadTestFriend(): Promise<TestCabin | null> {
  if (!testFriendEnabled()) {
    return null;
  }

  const response = await fetch("/test-friend", {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    return null;
  }

  const body: unknown = await response.json();
  const id = body && typeof body === "object" && typeof (body as { publicId?: unknown }).publicId === "string"
    ? (body as { publicId: string }).publicId
    : "";
  if (id.length === 0) {
    return null;
  }

  return { id };
}

/**
 * Add the test cabin to a friend list, replacing any row that already uses that
 * id. With no test cabin, the list is returned unchanged.
 */
export function mergeTestFriend<T extends ListedFriend>(people: T[], test: TestCabin | null): T[] {
  if (!test) {
    return people;
  }

  /**
   * A public id with the dashes removed and the letters lowercased, so the test
   * cabin matches however the list stored it.
   */
  const bare = (id: string): string => id.replace(/-/g, "").toLowerCase();
  const id = bare(test.id);
  const rest = people.filter((person) => bare(person.id) !== id);
  const row = { id, note: testFriendNote, label: testFriendNote } as T;
  rest.push(row);
  return rest;
}

/**
 * Whether this person is the test cabin, matched by public id or by the reserved
 * test-friend note.
 */
export function isTestFriend(person: { id: string; note?: string }, test: TestCabin | null): boolean {
  if (!test) {
    return false;
  }

  /**
   * The same bare id used when merging, so a dashed id still matches the test
   * cabin.
   */
  const bare = (id: string): string => id.replace(/-/g, "").toLowerCase();
  return bare(person.id) === bare(test.id) || person.note === testFriendNote;
}
