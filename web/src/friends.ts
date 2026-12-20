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
 *
 * `id` is the public id as typed or stored. Returns the bare form. Does not
 * check the length.
 */
function barePublicId(id: string): string {
  return id.replace(/-/g, "").toLowerCase();
}

/**
 * True when the friend field has no id to look up.
 *
 * `raw` is the typed field. Returns true when nothing remains after dashes and
 * spaces are ignored. Does not look the id up.
 */
export function friendIdBlank(raw: string): boolean {
  return barePublicId(raw).trim().length === 0;
}

/**
 * The line when Add is clicked with no id.
 *
 * Takes no parameters. Returns the prompt to type a public id. The field is
 * blank, so there is nothing to look up. Does not read the field.
 */
export function blankFriendLine(): string {
  return "Type their public id.";
}

/**
 * True when the typed id is this library.
 *
 * `raw` is the typed field and `ownId` is this library's public id. Returns
 * true when both bare ids match and the typed id is not blank. Dashes, spaces,
 * and letter case do not make it someone else. Does not add a friend.
 */
export function friendIdSelf(raw: string, ownId: string): boolean {
  const typed = barePublicId(raw).trim();
  const own = barePublicId(ownId).trim();
  return typed.length > 0 && typed === own;
}

/**
 * The line when Add is clicked with this library's own id.
 *
 * Takes no parameters. Returns the refusal. A library is not a friend of
 * itself. Does not read the field.
 */
export function ownFriendLine(): string {
  return "That id is this library.";
}

/**
 * A public id grouped as four blocks of four, which is how it is shown to a
 * person.
 *
 * `id` is the public id, with or without dashes. Returns the grouped form.
 * Does not look the id up.
 */
function formatPublicId(id: string): string {
  const bare = barePublicId(id);
  return bare.slice(0, 4) + "-" + bare.slice(4, 8) + "-" + bare.slice(8, 12) + "-" + bare.slice(12, 16);
}

/**
 * Trim a note and keep at most forty characters, the length the friends list
 * stores.
 *
 * `raw` is the typed note. Returns the trimmed, clipped note. Does not store it.
 */
function friendNote(raw: string): string {
  return raw.trim().slice(0, noteLimit);
}

/**
 * The label for a friend: their note when they have one, and otherwise the
 * grouped public id.
 *
 * `id` is the public id and `note` is the stored note. Returns the label shown
 * in lists. Does not change the stored row.
 */
function friendLabel(id: string, note: string): string {
  const clean = friendNote(note);
  return clean.length > 0 ? clean : formatPublicId(id);
}

/**
 * One line for a person: the grouped public id, and the note after a dash when
 * they have a note.
 *
 * `person` has an id and an optional note. Returns the display line. Does not
 * change the friends list.
 */
export function friendLine(person: { id: string; note?: string }): string {
  const id = formatPublicId(person.id);
  const note = friendNote(person.note ?? "");
  return note.length > 0 ? id + " — " + note : id;
}

/**
 * Read a stored friends list, skipping rows that are not objects with a string
 * id and label.
 *
 * `parsed` is JSON already parsed. Returns the kept rows. Each kept row stores
 * the bare id, the trimmed note, and a label taken from the note or the grouped
 * id. A missing note becomes empty. Does not write storage.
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
 * Insert a friend or replace the one with this public id.
 *
 * `people` is the current list, `id` is the public id, and `note` is the new
 * note, or null to leave whatever note was already stored. Returns a new list
 * with that friend at the end. Does not write storage.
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
 * Drop the friend with this public id.
 *
 * `people` is the current list and `id` is the public id to remove. Returns a
 * new list without that friend. Dashes and letter case do not matter for the
 * match. Does not write storage.
 */
export function removeFriend(people: FriendRow[], id: string): FriendRow[] {
  const bare = barePublicId(id);
  return people.filter((person) => person.id !== bare);
}
