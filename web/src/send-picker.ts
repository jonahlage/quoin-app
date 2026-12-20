// Recipient list for "Send to a friend". Empty until a later change fills it
// from the friends list. The seal screen only renders this; it does not fetch.

/**
 * Someone the seal screen can offer as a recipient, with the label it should
 * show.
 */
export type SendChoice = {
  id: string;
  label: string;
  note?: string;
};

let choices: SendChoice[] = [];
let selected: string | null = null;
let listener: (() => void) | null = null;
/**
 * Runs after a send, with the recipient it went to. Until a real handler is set,
 * it reports that nothing was sent.
 */
let afterSend: (recipientId: string | null) => Promise<boolean> = async () => false;

/**
 * The recipients currently on offer.
 *
 * Takes no parameters. Returns the list. The list stays empty until it is
 * filled from the friends, and the seal screen only draws what is here. Does
 * not copy the list.
 */
export function sendRecipients(): SendChoice[] {
  return choices;
}

/**
 * The id of the recipient that is selected, or null when nobody is.
 *
 * Takes no parameters. Returns the selected id. Does not change the selection.
 */
export function selectedRecipient(): string | null {
  return selected;
}

/**
 * Choose a recipient, or pass null to clear the choice, and tell the seal
 * screen to redraw.
 *
 * `id` is the recipient id, or null. Returns nothing. Writes the selection and
 * calls the redraw listener when one is set. Does not send.
 */
export function selectRecipient(id: string | null): void {
  selected = id;
  listener?.();
}

/**
 * Replace the recipient list.
 *
 * `next` is the new list. Returns nothing. A selection that is no longer in
 * the list is cleared, and the screen is told to redraw. Does not fetch
 * friends.
 */
export function setSendRecipients(next: SendChoice[]): void {
  choices = next;
  if (selected && !next.some((choice) => choice.id === selected)) {
    selected = null;
  }

  listener?.();
}

/**
 * Register the function that redraws the seal screen when the list or the
 * selection changes.
 *
 * `fn` is the redraw callback. Returns nothing. A later call replaces the
 * previous one. Does not redraw now.
 */
export function onSendRecipients(fn: () => void): void {
  listener = fn;
}

/**
 * Set the handler that runs after a send.
 *
 * `fn` receives the recipient and reports whether the send happened. Returns
 * nothing. Replaces the previous handler. Does not send.
 */
export function setAfterSend(fn: (recipientId: string | null) => Promise<boolean>): void {
  afterSend = fn;
}

/**
 * Tell the after-send handler that a send finished, and return whether it
 * counted.
 *
 * `recipientId` is who the scroll went to, or null. Returns the handler's
 * result. Does not post the letter.
 */
export function notifySent(recipientId: string | null): Promise<boolean> {
  return afterSend(recipientId);
}
