/**
 * A friend kept on this device: the public id without dashes, a short note, and
 * the label shown in lists.
 */
export type FriendRow = {
  id: string;
  label: string;
  note: string;
};

const noteLimit = 40;

/**
 * A public id with the dashes removed and the letters lowercased, so two typings
 * of the same id match.
 */
function barePublicId(id: string): string {
  return id.replace(/-/g, "").toLowerCase();
}

/**
 * A public id grouped as four blocks of four, which is how it is shown to a
 * person.
 */
function formatPublicId(id: string): string {
  const bare = barePublicId(id);
  return bare.slice(0, 4) + "-" + bare.slice(4, 8) + "-" + bare.slice(8, 12) + "-" + bare.slice(12, 16);
}

/**
 * Trim a note and keep at most forty characters, the length the friends list
 * stores.
 */
function friendNote(raw: string): string {
  return raw.trim().slice(0, noteLimit);
}

/**
 * The label for a friend: their note when they have one, and otherwise the
 * grouped public id.
 */
function friendLabel(id: string, note: string): string {
  const clean = friendNote(note);
  return clean.length > 0 ? clean : formatPublicId(id);
}

/**
 * One line for a person: the grouped public id, and the note after a dash when
 * they have a note.
 */
export function friendLine(person: { id: string; note?: string }): string {
  const id = formatPublicId(person.id);
  const note = friendNote(person.note ?? "");
  return note.length > 0 ? id + " — " + note : id;
}

/**
 * Read a stored friends list, skipping rows that are not objects with a string
 * id and label. Each kept row stores the bare id, the trimmed note, and a label
 * taken from the note or the grouped id.
 */
export function parseFriends(parsed: unknown): FriendRow[] {
  if (!Array.isArray(parsed)) {
    return [];
  }

  const people: FriendRow[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const id = (item as { id?: unknown }).id;
    const label = (item as { label?: unknown }).label;
    if (typeof id !== "string" || typeof label !== "string") {
      continue;
    }

    const stored = (item as { note?: unknown }).note;
    const note = typeof stored === "string" ? friendNote(stored) : "";
    const bare = barePublicId(id);
    people.push({ id: bare, note, label: friendLabel(bare, note) });
  }

  return people;
}

/**
 * Insert a friend or replace the one with this public id. A null note leaves
 * whatever note was already stored.
 */
export function upsertFriend(people: FriendRow[], id: string, note: string | null): FriendRow[] {
  const bare = barePublicId(id);
  const previous = people.find((person) => person.id === bare);
  const nextNote = note === null ? (previous?.note ?? "") : friendNote(note);
  const rest = people.filter((person) => person.id !== bare);
  rest.push({ id: bare, note: nextNote, label: friendLabel(bare, nextNote) });
  return rest;
}

/**
 * Drop the friend with this public id. Dashes and letter case do not matter for
 * the match.
 */
export function removeFriend(people: FriendRow[], id: string): FriendRow[] {
  const bare = barePublicId(id);
  return people.filter((person) => person.id !== bare);
}
