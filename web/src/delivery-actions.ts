// Which buttons a held scroll may show. The server still enforces the holder.

/**
 * What the holder of a scroll is allowed to do with it: read, append, or edit.
 */
export type HoldPermission = "read" | "append" | "edit";

/**
 * Which buttons a held scroll may show. The server still enforces what the
 * holder is actually allowed to do.
 */
export type HoldActions = {
  store: boolean;
  delete: boolean;
  edit: boolean;
  fonts: boolean;
  sendBack: boolean;
};

/**
 * Choose the buttons for a held scroll, leaving them all off outside the cabin.
 *
 * `input.permission` is read, append, or edit. `input.owner` is whether this
 * library owns the scroll. `input.edited` is whether the holder has changed it.
 * `input.inCabin` is whether the scroll is open in this cabin. Returns which
 * buttons to show. The owner may store, delete, edit, and change fonts. A
 * friend who may write may store, edit, change fonts, and send it back after a
 * change, and a friend who may only read may store or delete it. Does not talk
 * to the server.
 */
export function holdActions(input: {
  permission: HoldPermission;
  owner: boolean;
  edited: boolean;
  inCabin: boolean;
}): HoldActions {
  if (!input.inCabin) {
    return { store: false, delete: false, edit: false, fonts: false, sendBack: false };
  }

  const editable = input.permission === "append" || input.permission === "edit";
  if (input.owner) {
    return { store: true, delete: true, edit: true, fonts: true, sendBack: false };
  }

  if (!editable) {
    return { store: true, delete: true, edit: false, fonts: false, sendBack: false };
  }

  return {
    store: true,
    delete: false,
    edit: true,
    fonts: true,
    sendBack: input.edited,
  };
}
