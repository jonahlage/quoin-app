export const SLOT_COUNT = 4;
export const NAMED_LIMIT = 12;

/**
 * A named backup of the yard: the label shown on the button, and the layout text it
 * reopens.
 */
export type NamedSlot = {
  name: string;
  json: string;
};

/**
 * The layouts kept in this browser: four numbered slots, the latest autosave, and the
 * named backups.
 */
export type SlotBook = {
  slots: (string | null)[];
  autosave: string | null;
  named: NamedSlot[];
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A book with four empty slots, no autosave, and no named backups. */
export function emptyBook(): SlotBook {
  return { slots: Array(SLOT_COUNT).fill(null), autosave: null, named: [] };
}

/**
 * Reads a book from stored text. A missing or broken value comes back empty, and a
 * named row without a real name and layout is skipped.
 */
export function readBook(raw: string | null): SlotBook {
  const empty = emptyBook();
  if (!raw) {
    return empty;
  }
  try {
    const parsed = JSON.parse(raw) as { slots?: unknown; autosave?: unknown; named?: unknown };
    const slots = Array.isArray(parsed.slots) ? parsed.slots : [];
    const named = Array.isArray(parsed.named) ? parsed.named : [];
    return {
      slots: empty.slots.map((_, index) => (typeof slots[index] === "string" ? slots[index] : null)),
      autosave: typeof parsed.autosave === "string" ? parsed.autosave : null,
      named: named.flatMap((item) => {
        if (!item || typeof item !== "object") {
          return [];
        }
        const row = item as { name?: unknown; json?: unknown };
        if (typeof row.name !== "string" || row.name.length === 0 || typeof row.json !== "string") {
          return [];
        }
        return [{ name: row.name, json: row.json }];
      }),
    };
  } catch {
    return empty;
  }
}

/**
 * Stores a layout in one of the four numbered slots. An index outside those four
 * returns the same book unchanged.
 */
export function writeSlot(book: SlotBook, index: number, json: string): SlotBook {
  if (index < 0 || index >= SLOT_COUNT) {
    return book;
  }
  const slots = book.slots.slice();
  slots[index] = json;
  return { slots, autosave: book.autosave, named: book.named.slice() };
}

/**
 * Stores the latest layout as the autosave, and leaves the numbered slots and named
 * backups as they were.
 */
export function withAutosave(book: SlotBook, json: string): SlotBook {
  return { slots: book.slots.slice(), autosave: json, named: book.named.slice() };
}

/**
 * Saves a named backup at the front of the list, replacing one that already has that
 * name. Once twelve are kept, the oldest falls off.
 */
export function keepNamed(book: SlotBook, name: string, json: string): SlotBook {
  const named = [{ name, json }, ...book.named.filter((item) => item.name !== name)];
  return { slots: book.slots.slice(), autosave: book.autosave, named: named.slice(0, NAMED_LIMIT) };
}

/**
 * A backup name from the date and the clock, down to the second, so two clears in the
 * same minute stay distinct.
 */
export function backupStamp(when: Date): string {
  const hour24 = when.getHours();
  const hour = hour24 % 12 || 12;
  const minute = String(when.getMinutes()).padStart(2, "0");
  const second = String(when.getSeconds()).padStart(2, "0");
  const ampm = hour24 < 12 ? "AM" : "PM";
  const month = MONTHS[when.getMonth()] ?? "Jan";
  return `Backup ${month} ${when.getDate()}, ${when.getFullYear()}, ${hour}:${minute}:${second} ${ampm}`;
}

/**
 * Uses the stamp as the backup name, or appends a number when that name is already
 * kept.
 */
export function uniqueBackupName(book: SlotBook, stamp: string): string {
  const names = new Set(book.named.map((item) => item.name));
  if (!names.has(stamp)) {
    return stamp;
  }
  let extra = 2;
  while (names.has(`${stamp} (${extra})`)) {
    extra += 1;
  }
  return `${stamp} (${extra})`;
}

/**
 * Names a backup of the current layout and returns the book that holds it, so clearing
 * the yard does not throw the work away.
 */
export function prepareBlank(book: SlotBook, json: string, when: Date): { book: SlotBook; name: string } {
  const name = uniqueBackupName(book, backupStamp(when));
  return { book: keepNamed(book, name, json), name };
}
