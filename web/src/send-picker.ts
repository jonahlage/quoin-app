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
 * The recipients currently on offer. The list stays empty until it is filled
 * from the friends, and the seal screen only draws what is here.
 */
export function sendRecipients(): SendChoice[] {
  return choices;
}

/**
 * The id of the recipient that is selected, or null when nobody is.
 */
export function selectedRecipient(): string | null {
  return selected;
}

/**
 * Choose a recipient, or pass null to clear the choice, and tell the seal screen
 * to redraw.
 */
export function selectRecipient(id: string | null): void {
  selected = id;
  listener?.();
}

/**
 * Replace the recipient list. A selection that is no longer in the list is
 * cleared, and the screen is told to redraw.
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
 * selection changes. A later call replaces the previous one.
 */
export function onSendRecipients(fn: () => void): void {
  listener = fn;
}

/**
 * Set the handler that runs after a send. It receives the recipient and reports
 * whether the send happened.
 */
export function setAfterSend(fn: (recipientId: string | null) => Promise<boolean>): void {
  afterSend = fn;
}

/**
 * Tell the after-send handler that a send finished, and return whether it
 * counted.
 */
export function notifySent(recipientId: string | null): Promise<boolean> {
  return afterSend(recipientId);
}
