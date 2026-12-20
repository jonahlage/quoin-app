/**
 * What one Keep click should do. Ask leaves the slot alone. Write stores the yard.
 */
export type KeepStep = "ask" | "write";

/**
 * Whether stored slot text is a layout.
 *
 * `json` is the slot text, or null or undefined when the slot is empty.
 * Returns true only for a non-empty string. An empty string is not a layout.
 * Does not read storage.
 */
export function slotFilled(json: string | null | undefined): boolean {
  return typeof json === "string" && json.length > 0;
}

/**
 * The line shown before a full slot is replaced.
 *
 * `index` is the slot from zero. Returns the ask that names the button, which
 * starts at one. Does not write the slot.
 */
export function replaceAsk(index: number): string {
  const number = index + 1;
  return `Slot ${number} already holds a yard. Click Keep ${number} again to replace it.`;
}

/**
 * Decide what one Keep click should do.
 *
 * `filled` is whether the slot already holds a yard, `note` is the line on
 * screen, and `index` is the slot from zero. Returns `write` for an empty
 * slot, or for a full slot while that slot's ask is still the note. Any other
 * line on a full slot returns `ask`, so the next click asks again. Does not
 * write the slot.
 */
export function keepStep(filled: boolean, note: string, index: number): KeepStep {
  // A second click writes only while this slot's ask is still showing. Any
  // other note means the first click has to ask again.
  if (!filled || note === replaceAsk(index)) {
    return "write";
  }
  return "ask";
}
