/**
 * The line shown when a saved scroll is opened.
 *
 * `title` is the scroll title. Returns the notice. A blank title is called
 * Untitled. Does not open the scroll.
 */
export function openedScrollNotice(title: string): string {
  const shown = title.trim().length > 0 ? title.trim() : "Untitled";
  return shown + " is open.";
}
