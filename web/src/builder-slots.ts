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

/**
 * A book with four empty slots, no autosave, and no named backups.
 *
 * Takes no parameters. Returns a new empty book. Does not read storage.
 */
export function emptyBook(): SlotBook {
  return { slots: Array(SLOT_COUNT).fill(null), autosave: null, named: [] };
}

/**
 * Read a book from stored text.
 *
 * `raw` is the stored JSON, or null when nothing was stored. Returns a book
 * with four slots. A missing or broken value comes back empty, and a named
 * row without a real name and layout is skipped. Extra slot entries past the
 * four are ignored. Does not write storage.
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
      // Keep exactly four slots. A missing or non-string entry stays empty so
      // a damaged book cannot grow past the numbered buttons.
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
 * Whether a numbered slot holds a layout.
 *
 * `book` is the slot book and `index` is the slot from zero. Returns true
 * only when that slot holds a non-empty string. An empty string does not
 * count, and an index outside the four slots does not either. Does not
 * change the book.
 */
export function slotKept(book: SlotBook, index: number): boolean {
  const json = book.slots[index];
  return typeof json === "string" && json.length > 0;
}

/**
 * Store a layout in one of the four numbered slots.
 *
 * `book` is the slot book, `index` is the slot from zero, and `json` is the
 * layout text. Returns a new book with that slot written. An index outside
 * those four returns the same book unchanged. Autosave and named backups are
 * copied and left as they were. Does not write storage.
 */
export function writeSlot(book: SlotBook, index: number, json: string): SlotBook {
  if (index < 0 || index >= SLOT_COUNT) {
    return book;
  }
  // Copy the slot list so the live book stays put if a later write fails.
  const slots = book.slots.slice();
  slots[index] = json;
  return { slots, autosave: book.autosave, named: book.named.slice() };
}

/**
 * Store the latest layout as the autosave.
 *
 * `book` is the slot book and `json` is the layout text. Returns a new book
 * with that autosave. The numbered slots and named backups are copied and
 * left as they were. Does not write storage.
 */
export function withAutosave(book: SlotBook, json: string): SlotBook {
  return { slots: book.slots.slice(), autosave: json, named: book.named.slice() };
}

/**
 * Save a named backup at the front of the list.
 *
 * `book` is the slot book, `name` is the backup name, and `json` is the
 * layout text. Returns a new book with that backup first, replacing one that
 * already has that name. Once twelve are kept, the oldest falls off. The
 * numbered slots and autosave are copied and left as they were. Does not
 * write storage.
 */
export function keepNamed(book: SlotBook, name: string, json: string): SlotBook {
  // Drop an older backup with the same name so the list does not keep two
  // copies, then trim to the named limit from the front.
  const named = [{ name, json }, ...book.named.filter((item) => item.name !== name)];
  return { slots: book.slots.slice(), autosave: book.autosave, named: named.slice(0, NAMED_LIMIT) };
}

/**
 * A backup name from the date and the clock.
 *
 * `when` is the time of the backup. Returns a name down to the second, so two
 * clears in the same minute stay distinct. Midnight and noon use 12. Does not
 * look at kept names.
 */
export function backupStamp(when: Date): string {
  const hour24 = when.getHours();
  // Hour 0 and hour 12 both show as 12 on a twelve-hour clock.
  const hour = hour24 % 12 || 12;
  const minute = String(when.getMinutes()).padStart(2, "0");
  const second = String(when.getSeconds()).padStart(2, "0");
  const ampm = hour24 < 12 ? "AM" : "PM";
  const month = MONTHS[when.getMonth()] ?? "Jan";
  return `Backup ${month} ${when.getDate()}, ${when.getFullYear()}, ${hour}:${minute}:${second} ${ampm}`;
}

/**
 * A backup name that is not already kept.
 *
 * `book` is the slot book and `stamp` is the preferred name. Returns the
 * stamp, or the stamp with a number from 2 up when that name is already
 * kept. Does not save a backup.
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
 * Name a backup of the current layout and return the book that holds it.
 *
 * `book` is the slot book, `json` is the layout text, and `when` is the time
 * of the backup. Returns the new book and the name used, so clearing the yard
 * does not throw the work away. Does not write storage.
 */
export function prepareBlank(book: SlotBook, json: string, when: Date): { book: SlotBook; name: string } {
  const name = uniqueBackupName(book, backupStamp(when));
  return { book: keepNamed(book, name, json), name };
}
