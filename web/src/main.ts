import { arrivalBlocked, arrivalBlockedNotice } from "./arrival-gate";
import { placeEar, playFoley, playSip, setSoundMuted, soundMuted, startAmbience } from "./ambience";
import { holdActions, type HoldPermission } from "./delivery-actions";
import { canonicalize, EMPTY_DOCUMENT, markFits } from "./document";
import { blankFriendLine, friendIdBlank, friendIdSelf, friendLine, ownFriendLine, parseFriends, removeFriend, upsertFriend, type FriendRow } from "./friends";
import { mountHall } from "./hall";
import { notifySent, onSendRecipients, selectRecipient, selectedRecipient, sendRecipients, setAfterSend, setSendRecipients } from "./send-picker";
import { sheetsFor, shiftMm } from "./imposition";
import { sessionKeysToClear } from "./cabin-session";
import { guideView, markGuideDone, type GuidePlace } from "./cabin-guide";
import { encodeExtensions } from "./credential-json";
import { loadIdentity, loadIdentityFor, saveIdentity, clearIdentity } from "./key-store";
import { composeLetter, deliveryNotice, holderShelfLabel, nextRound, roundsUntouched } from "./letter-page";
import { openedScrollNotice } from "./opened-notice";
import { getCipherBlob, listLetters, putCipherBlob, receiveLetter, sectionBytes, sendLetter, updateLetter, type LetterSectionView, type LetterView, type PermissionName } from "./mailbox";
import { openBackup, openWithRaw, packStoredBackup, recoveryPhrase, sealBackup, sealWithRaw, splitStoredBackup, type KeyBackup } from "./recovery";
import { appendPlate } from "./plates";
import { callWithOptionalPrf, currentPrf, rememberPrf, retrySignInWithoutPrf, withPrf } from "./prf";
import { visibleDrafts } from "./shelf-rows";
import { isTestFriend, loadTestFriend, mergeTestFriend, type TestCabin } from "./test-friend";
import { hideBack } from "./stance-chrome";
import {
  clampPage,
  foldPress,
  nextPage,
  previousPage,
  readerShiftMm,
  unfoldPress,
  type Folded,
  type PressSide,
} from "./reader";
import {
  barePublicId,
  base64Url as encodeBase64Url,
  base64UrlDecode,
  decryptEnvelope,
  decryptWithKey,
  encryptFor,
  encryptWithKey,
  formatPublicId,
  generateIdentity,
  identityFromPkcs8,
  importEncPublic,
  sha256Hex,
  signBytes,
  takeFreshExport,
  readEnvelope,
  readLinkEnvelope,
  sealPlaintext,
  type IdentityKeys,
} from "./vault";

/**
 * Finds a required element and throws if it is missing, so the rest of the desk can use the
 * node without a null check.
 *
 * `selector` is the CSS selector. Returns the matching element. Throws when nothing matches.
 * Does not create the node.
 */
function required<T extends Element>(selector: string): T {
  const found = document.querySelector<T>(selector);
  // The desk markup is fixed, so a missing node is a broken page, not a case to skip.
  if (!found) {
    throw new Error("Missing " + selector);
  }

  return found;
}

const state = required<HTMLElement>("#desk-state");
const editor = required<HTMLFormElement>("#editor");
const titleInput = required<HTMLInputElement>("#title");
const pageCountInput = required<HTMLSelectElement>("#page-count");
const thicknessInput = required<HTMLInputElement>("#thickness");
const shiftValue = required<HTMLElement>("#shift-value");
const sideButton = required<HTMLButtonElement>("#side");
const foldButton = required<HTMLButtonElement>("#fold");
const sealButton = required<HTMLButtonElement>("#seal");
const proofLink = required<HTMLInputElement>("#proof-link");
const paragraphInput = required<HTMLTextAreaElement>("#paragraph");
const scrollRead = required<HTMLElement>("#scroll-read");
const sheet = required<HTMLElement>(".sheet");
const press = required<HTMLElement>("#press");
const reader = required<HTMLElement>("#reader");
const proofRoot = required<HTMLElement>("#proof");
const proofForm = required<HTMLFormElement>("#proof-form");
const markBlock = required<HTMLSelectElement>("#mark-block");
const markKind = required<HTMLSelectElement>("#mark-kind");
const markLabel = required<HTMLInputElement>("#mark-label");
const markBody = required<HTMLTextAreaElement>("#mark-body");
const markSubmit = required<HTMLButtonElement>("#mark-submit");
const gate = required<HTMLElement>("#gate");
const signInButton = required<HTMLButtonElement>("#sign-in");
const newDeskButton = required<HTMLButtonElement>("#new-desk");
const gateChoices = required<HTMLElement>("#gate-choices");
const openSignIn = required<HTMLButtonElement>("#open-sign-in");
const signInPanel = required<HTMLElement>("#sign-in-panel");
const recoverCabin = required<HTMLButtonElement>("#recover-cabin");
const signInBack = required<HTMLButtonElement>("#sign-in-back");
const signInMore = required<HTMLElement>("#sign-in-more");
const enterHall = required<HTMLButtonElement>("#enter-hall");
const signOutButton = required<HTMLButtonElement>("#sign-out");
const drafts = required<HTMLElement>("#drafts");
const wax = required<HTMLImageElement>("#wax");
const deskButton = required<HTMLButtonElement>("#to-desk");
const newScrollButton = required<HTMLButtonElement>("#new-scroll");
const deleteButton = required<HTMLButtonElement>("#delete-scroll");
const hallBack = required<HTMLButtonElement>("#hall-back");
const faceTyped = required<HTMLButtonElement>("#face-typed");
const faceElegant = required<HTMLButtonElement>("#face-elegant");
const faceMedieval = required<HTMLButtonElement>("#face-medieval");
const faceChoices = required<HTMLElement>(".face-choices");
const foldLabel = required<HTMLElement>("#fold .mark-label");
const picaGrid = required<SVGSVGElement>("#pica-grid");
const sheetToggle = required<HTMLButtonElement>("#sheet-toggle");
const stage = required<HTMLElement>("#stage");
const volume = required<HTMLElement>("#volume");
const volumeTurn = required<HTMLElement>("#volume-turn");
const volumeFrame = required<HTMLElement>("#volume-frame");
const openBook = required<HTMLElement>("#open-book");
const closedBook = required<HTMLElement>("#closed-book");
const closedTitle = required<HTMLElement>("#closed-title");
const stamp = required<HTMLElement>("#stamp");
const flight = required<HTMLElement>("#flight");
const flightBook = required<HTMLElement>("#flight-book");
const flightTitle = required<HTMLElement>("#flight-title");
const quill = required<HTMLImageElement>("#quill");
const quillMirror = required<HTMLElement>("#quill-mirror");
const coinA = required<HTMLButtonElement>("#coin-a");
const coinB = required<HTMLButtonElement>("#coin-b");
const mug = required<HTMLButtonElement>("#mug");
const raven = required<HTMLElement>("#raven");
const arrival = required<HTMLElement>("#arrival");
const soundToggle = required<HTMLButtonElement>("#sound-toggle");
const sendPanel = required<HTMLElement>("#send-panel");
const friendsPanel = required<HTMLElement>("#friends-panel");
const friendList = required<HTMLElement>("#friend-list");
const waitingList = required<HTMLElement>("#waiting-list");
const waitingLabel = required<HTMLElement>("#waiting-label");
const friendsEmpty = required<HTMLElement>("#friends-empty");
const friendsOpen = required<HTMLButtonElement>("#friends-open");
const sendEmpty = required<HTMLElement>("#send-empty");
const friendPicks = required<HTMLElement>("#friend-picks");
const sendFlyButton = required<HTMLButtonElement>("#send-fly");
const namePanel = required<HTMLFormElement>("#name-panel");
const scrollName = required<HTMLInputElement>("#scroll-name");
const sealedActions = required<HTMLElement>("#sealed-actions");
const moveShelfButton = required<HTMLButtonElement>("#move-shelf");
const deliveryEdit = required<HTMLButtonElement>("#delivery-edit");
const deliveryDelete = required<HTMLButtonElement>("#delivery-delete");
const sendRavenButton = required<HTMLButtonElement>("#send-raven");
const sendFriendId = required<HTMLInputElement>("#send-friend-id");
const sendAddButton = required<HTMLButtonElement>("#send-add");
const backupPanel = required<HTMLElement>("#backup-panel");
const backupWords = required<HTMLElement>("#backup-words");
const backupDone = required<HTMLButtonElement>("#backup-done");
const cabinGuide = required<HTMLElement>("#cabin-guide");
const guideStepText = required<HTMLElement>("#cabin-guide-step");
const guideCount = required<HTMLElement>("#cabin-guide-count");
const guideBody = required<HTMLElement>("#cabin-guide-body");
const guideNext = required<HTMLButtonElement>("#cabin-guide-next");
const guideSkip = required<HTMLButtonElement>("#cabin-guide-skip");
const restoreKeys = required<HTMLButtonElement>("#restore-keys");
const unlockPasskey = required<HTMLButtonElement>("#unlock-passkey");
const restorePhrase = required<HTMLInputElement>("#restore-phrase");
const ravenArrival = required<HTMLButtonElement>("#raven-arrival");
const sendBackButton = required<HTMLButtonElement>("#send-back");
const friendIdInput = required<HTMLInputElement>("#friend-id");
const friendNoteInput = required<HTMLInputElement>("#friend-note");
const friendsPublicId = required<HTMLElement>("#friends-public-id");
const addFriendButton = required<HTMLButtonElement>("#add-friend");
const shelfRows = Array.from(document.querySelectorAll<HTMLElement>("#drafts .shelf-row"));

type LooseBlock = Record<string, unknown>;

type Face = "typed" | "elegant" | "medieval";

type Book = {
  version: 1;
  title: string;
  runningHead: string;
  pageCount: 4 | 8 | 16;
  thicknessMm: number;
  face: Face;
  blocks: LooseBlock[];
};

type Scrub = {
  pointerId: number;
  startX: number;
  origin: number;
  moved: boolean;
  fromButton: boolean;
};

let thicknessMm = 0.1;
let side: PressSide = "front";
let pressSheet = 0;
let held: Folded | null = null;
let foldProgress = 0;
let readerPage = 1;
let sourceBlocks: LooseBlock[] = [];
let paragraphId = "";
let scrub: Scrub | null = null;
let ignoreFoldClick = false;
let animToken = 0;
let settleTimer = 0;
let animating = false;
let readerVisible = false;
let moving = false;
let turning = false;
let flipToken = 0;
const writingHint = "Type on the scroll. Tab moves between the title and the words. Esc steps back.";
let writingHintShown = false;

type DeskView = "book" | "sheet" | "reader" | "closed" | "proof";
type FoldOrigin = "book" | "sheet";

let view: DeskView = "book";
let foldOrigin: FoldOrigin = "book";

/**
 * Aligns the writing surface with the open scroll. A proof or an arrival is centered instead,
 * and a capture or any other view is left where it is.
 *
 * Takes no parameters. Returns nothing. Moves the volume onto the hall scroll, or centers a
 * proof or arrival. Leaves a capture or any other view where it is.
 */
function placeWriting(): void {
  if (volume.classList.contains("is-capture")) {
    return;
  }

  // A proof or an arrival is centered on the desk, not laid on the hall scroll.
  if (!proofRoot.hidden || !arrival.hidden) {
    volume.style.left = "50%";
    volume.style.top = "7%";
    volume.style.width = "min(640px, 90%)";
    volume.style.height = "auto";
    volume.style.transform = "translateX(-50%)";
    return;
  }

  if (openBook.hidden || view !== "book") {
    return;
  }

  const rect = hall.scrollRect();
  if (!rect) {
    return;
  }

  volume.style.transform = "none";
  volume.style.left = rect.left.toFixed(1) + "px";
  volume.style.top = rect.top.toFixed(1) + "px";
  volume.style.width = rect.width.toFixed(1) + "px";
  volume.style.height = rect.height.toFixed(1) + "px";
}

/**
 * Shows the new-scroll button only on an empty table, and places it on the hall's empty-table
 * mark, or in the middle of the view when that mark is missing.
 *
 * Takes no parameters. Returns nothing. Hides the new-scroll button unless the table is empty,
 * then places it on the hall mark or in the middle of the view.
 */
function placeEmptyCta(): void {
  const empty = document.body.dataset.empty === "1";
  newScrollButton.hidden = !empty;
  // The empty table is the only place a new scroll starts.
  if (!empty) {
    return;
  }

  const at = hall.emptyAnchor();
  if (!at) {
    newScrollButton.style.left = "50%";
    newScrollButton.style.top = "48%";
  } else {
    newScrollButton.style.left = at.left.toFixed(1) + "px";
    newScrollButton.style.top = at.top.toFixed(1) + "px";
  }
  newScrollButton.style.transform = "translate(-50%, -50%)";
}

const hall = mountHall(stage, {
  /**
   * Opens the scroll the reader picked from the shelf, and reports a failure in the status line.
   *
   * `id` is the draft id. Returns nothing. Opens that scroll from the shelf and reports a
   * failure in the status line.
   */
  onOpenScroll(id: string) {
    takeFromShelf(id).catch(() => {
      fail("Something went wrong. Try again.");
    });
  },
  /**
   * Starts a blank scroll from the empty table, and reports a failure in the status line.
   *
   * Takes no parameters. Returns nothing. Starts a blank scroll and reports a failure in the
   * status line.
   */
  onNewScroll() {
    startFromOutline().catch(() => {
      fail("Something went wrong. Try again.");
    });
  },
  /**
   * Plays the coin sound the hall asked for.
   *
   * Takes no parameters. Returns nothing. Plays the coin sound.
   */
  onCoin() {
    burst("coin");
  },
  /**
   * Plays the recorded sip, or the synthesized mug sound when that recording does not play.
   *
   * Takes no parameters. Returns nothing. Plays the recorded sip, or the synthesized mug sound
   * when that recording does not play.
   */
  onSip() {
    if (!playSip()) {
      burst("mug");
    }
  },
  /**
   * Plays the wing sound the hall asked for.
   *
   * Takes no parameters. Returns nothing. Plays the wing sound.
   */
  onWing() {
    burst("wing");
  },
  /**
   * Refreshes the toolbar after the hall changes view, and repaints the ink when the table or
   * the open page is showing.
   *
   * Takes no parameters. Returns nothing. Refreshes the toolbar and, on the table or the open
   * page, repaints the ink.
   */
  onView() {
    syncBar();
    if (hall.view() === "table" || hall.view() === "page") {
      paintHallInk();
    }
  },
  /**
   * Keeps the writing surface, the empty-table button, and the ear lined up with the hall on
   * each frame.
   *
   * Takes no parameters. Returns nothing. Lines the writing surface, the empty-table button,
   * and the ear up with the hall.
   */
  onFrame() {
    placeWriting();
    placeEmptyCta();
    placeEar(hall.ear());
  },
  /**
   * Plays a footstep as the view moves through the hall.
   *
   * Takes no parameters. Returns nothing. Plays a footstep.
   */
  onStep() {
    burst("step");
  },
  /**
   * Does nothing on its own. Cricket sound already follows the open doors, so this hook must not
   * start a second bed.
   *
   * Takes no parameters. Returns nothing. Does not start a second cricket bed.
   */
  onCrickets() {
    // Crickets are part of the outdoor bed, which follows the open doors.
  },
  /**
   * Opens the letter that was waiting once the hall finishes breaking its seal.
   *
   * Takes no parameters. Returns nothing. Opens the waiting letter when one is pending.
   */
  onBreakSeal() {
    const letter = pendingDelivery;
    if (!letter) {
      return;
    }

    void openHeld(letter);
  },
  /**
   * Opens the page for writing, focuses the title or the body, and shows the writing hint the
   * first time.
   *
   * Takes no parameters. Returns nothing. Opens the page for writing, focuses a field, and
   * shows the writing hint the first time. A sealed scroll is left alone.
   */
  onRead() {
    if (hall.sealed()) {
      return;
    }

    // A sealed scroll is not opened for writing.

    resumeAudio();
    void hall.readPage().then(() => {
      if (hall.sealed() || hall.view() !== "page") {
        return;
      }

      if (titleInput.value.trim().length === 0) {
        titleInput.focus();
      } else {
        paragraphInput.focus();
      }

      paintHallInk();
      focusWriting();
      if (!writingHintShown) {
        writingHintShown = true;
        notice(writingHint);
      }
    });
  },
  /**
   * Moves the caret to the title or the body at the requested index. A read-only field is left
   * alone.
   *
   * `field` is title or body, and `index` is the caret. Returns nothing. Moves the caret unless
   * the field is read-only.
   */
  onPlaceCaret(field, index) {
    const input = field === "title" ? titleInput : paragraphInput;
    if (input.readOnly) {
      return;
    }

    const clamped = Math.max(0, Math.min(index, input.value.length));
    input.focus();
    input.setSelectionRange(clamped, clamped);
    paintHallInk();
  },
  /**
   * Enters the hall from the gate, and reports a failure in the status line.
   *
   * Takes no parameters. Returns nothing. Enters the hall from the gate and reports a failure
   * in the status line.
   */
  onEnterDoor() {
    enterFromGate().catch(() => {
      fail("Something went wrong. Try again.");
    });
  },
  /**
   * Plays the door sound when the gate shuts.
   *
   * Takes no parameters. Returns nothing. Plays the door sound.
   */
  onDoorShut() {
    burst("door");
  },
});

type Pose = { x: number; y: number; rx: number; ry: number };
const pose: Pose = { x: 0, y: 0, rx: 0, ry: 0 };

type Drag = {
  id: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
  orx: number;
  ory: number;
  orbit: boolean;
  moved: boolean;
};

let drag: Drag | null = null;
let book: Book = {
  version: 1,
  title: "",
  runningHead: "",
  pageCount: 8,
  thicknessMm: 0.1,
  face: "typed",
  blocks: [],
};
let sealStep: "" | "name" | "after" | "send" | "delivery" = "";
let deliveryHold: { permission: HoldPermission; owner: boolean; edited: boolean; letterId: string } | null = null;
let pendingDelivery: LetterView | null = null;
let tableSealed = false;
let proofBlocks: ProofBlock[] = [];
let proofPlain = "";
let proofKey: Uint8Array | null = null;
let identityKeys: IdentityKeys | null = null;
let lastSeal: { hash: string; envelope: string } | null = null;
let arrivalId = "";
let heldLetter: LetterView | null = null;
let heldScroll: {
  id: string;
  ownerId: string;
  permission: "read" | "append" | "edit";
  originalTitle: string;
  originalBody: string;
  envelopeJson: string;
  contentHash: string;
  additions: Array<{ author: string; text: string }>;
  prior: LetterSectionView[];
} | null = null;
let identityTask: Promise<IdentityKeys | null> | null = null;
let inboxStarted = false;
let testCabin: TestCabin | null = null;

/**
 * Starts the inbox poll once, immediately and then every five seconds. A later call does not
 * start a second poll.
 *
 * Takes no parameters. Returns nothing. Starts one inbox poll, immediately and then every five
 * seconds. A later call does not start a second poll.
 */
function beginInbox(): void {
  if (inboxStarted) {
    return;
  }

  // One poll is enough; a second interval would fetch the same letters twice.

  inboxStarted = true;
  window.setInterval(() => {
    void watchInbox();
  }, 5000);
  void watchInbox();
}

type ProofBlock = {
  id: string;
  kind: string;
  page: number;
  text: string;
  caption: string;
  plate: string;
};

type ProofMark = {
  id: string;
  blockId: string;
  kind: string;
  body: string;
  label: string;
};

type SealedBook = {
  title: string;
  runningHead: string;
  pageCount: 4 | 8 | 16;
  face: Face;
  blocks: ProofBlock[];
  marks: ProofMark[];
};

const elsewhere =
  "This browser does not have the key for these scrolls yet. Enter the twelve words you wrote down.";
const signedInElsewhere = "Signed in. " + elsewhere;

let toastTimer = 0;

/**
 * Clears the status line after a few seconds, but only while it still shows the same message,
 * so a newer line is left up.
 *
 * `text` is the message that may still be showing. Returns nothing. Clears the status line
 * after a few seconds only while that same message is still up.
 */
function clearToast(text: string): void {
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    // A newer message must stay; only this same line is cleared.
    if (state.textContent === text) {
      state.textContent = "";
      state.removeAttribute("title");
      state.classList.remove("is-error", "is-notice");
    }
  }, 4500);
}

/**
 * Writes a status message and cancels any pending clear, so the line stays until something
 * else replaces it.
 *
 * `text` is the status message. Returns nothing. Writes the line and cancels any pending clear,
 * so it stays until something else replaces it.
 */
function say(text: string): void {
  window.clearTimeout(toastTimer);
  state.textContent = text;
  state.title = text;
  state.classList.remove("is-error", "is-notice");
}

/**
 * Focuses the title when it is empty and editable, otherwise the body. Does nothing when the
 * chosen field is read-only.
 *
 * Takes no parameters. Returns nothing. Focuses the title when it is empty and editable,
 * otherwise the body. Leaves a read-only field alone.
 */
function focusWriting(): void {
  if (titleInput.readOnly && paragraphInput.readOnly) {
    return;
  }

  // An empty title is the first thing to fill; otherwise the body takes the caret.
  const field = !titleInput.readOnly && titleInput.value.trim().length === 0 ? titleInput : paragraphInput;
  if (field.readOnly) {
    return;
  }

  field.focus();
}

/**
 * Shows a notice in the status line and lets it fade after a few seconds.
 *
 * `text` is the notice. Returns nothing. Shows it in the status line and lets it fade after a
 * few seconds.
 */
function notice(text: string): void {
  state.textContent = text;
  state.title = text;
  state.classList.remove("is-error");
  state.classList.add("is-notice");
  clearToast(text);
}

/**
 * Shows an error in the status line and lets it fade after a few seconds.
 *
 * `text` is the error. Returns nothing. Shows it in the status line and lets it fade after a
 * few seconds.
 */
function fail(text: string): void {
  state.textContent = text;
  state.title = text;
  state.classList.remove("is-notice");
  state.classList.add("is-error");
  clearToast(text);
}

/**
 * Checks that a value is a plain object, so later parsers can read its fields.
 *
 * `value` is the unknown payload. Returns true for a plain object. Does not change the page.
 */
function isRecord(value: unknown): value is LooseBlock {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads the token from a /p/ path. Returns empty when the path is not a single proof segment.
 *
 * Takes no parameters. Returns the token from a /p/ path, or empty when the path is not a
 * single proof segment. Does not change the page.
 */
function proofToken(): string {
  const path = window.location.pathname;
  const prefix = "/p/";
  if (!path.startsWith(prefix)) {
    return "";
  }

  const token = path.slice(prefix.length);
  if (token.length === 0 || token.includes("/")) {
    return "";
  }

  try {
    return decodeURIComponent(token);
  } catch {
    // A broken percent-escape is not a proof token.
    return "";
  }
}

/**
 * Reads a 32-character draft id from the URL hash, and ignores any other hash.
 *
 * Takes no parameters. Returns a 32-character draft id from the URL hash, or empty for any
 * other hash. Does not change the page.
 */
function draftIdFromHash(): string {
  const raw = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  return /^[0-9a-f]{32}$/.test(raw) ? raw : "";
}

/**
 * Reads a 32-character draft id from a response body, or empty when the body has none.
 *
 * `body` is a response payload. Returns a 32-character draft id, or empty when the body has
 * none. Does not change the page.
 */
function draftId(body: unknown): string {
  if (!isRecord(body)) {
    return "";
  }

  const id = body.id;
  return typeof id === "string" && /^[0-9a-f]{32}$/.test(id) ? id : "";
}

/**
 * Keeps an elegant or medieval face, and uses the typed face for anything else.
 *
 * `value` is a stored face. Returns elegant or medieval when those were stored, otherwise the
 * typed face. Does not change the page.
 */
function faceOf(value: unknown): Face {
  if (value === "elegant" || value === "medieval") {
    return value;
  }

  return "typed";
}

/**
 * Puts the chosen typeface on the sheet, reader, proof, and open book, and marks the matching
 * face button pressed.
 *
 * `face` is the chosen typeface. Returns nothing. Puts that face on the sheet, reader, proof,
 * and open book, and marks the matching button pressed.
 */
function applyFace(face: Face): void {
  const name = face === "elegant" ? "face-elegant" : face === "medieval" ? "face-medieval" : "face-typed";
  // One face class is kept on every writing surface so the ink matches.
  for (const el of [sheet, reader, proofRoot, openBook]) {
    el.classList.remove("face-typed", "face-elegant", "face-medieval");
    el.classList.add(name);
  }

  faceTyped.setAttribute("aria-pressed", face === "typed" ? "true" : "false");
  faceElegant.setAttribute("aria-pressed", face === "elegant" ? "true" : "false");
  faceMedieval.setAttribute("aria-pressed", face === "medieval" ? "true" : "false");
}

/**
 * Returns the font stack the hall should paint so the ink matches the chosen face.
 *
 * `face` is the chosen typeface. Returns the font stack the hall should paint. Does not change
 * the page.
 */
function inkFace(face: Face): string {
  if (face === "elegant") {
    return "\"Great Vibes\", cursive";
  }

  if (face === "medieval") {
    return "Almendra, \"Palatino Linotype\", Palatino, serif";
  }

  return "\"Source Serif 4\", \"Palatino Linotype\", Palatino, serif";
}

/**
 * Stores the face on the open book, applies it to the surfaces, and repaints the ink.
 *
 * `face` is the chosen typeface. Returns nothing. Stores it on the open book, applies it to the
 * surfaces, and repaints the ink.
 */
function chooseFace(face: Face): void {
  book.face = face;
  applyFace(face);
  growParagraph();
  paintHallInk();
}

/**
 * Accepts 4, 8, or 16 pages and treats any other value as eight, which is the desk default.
 *
 * `value` is a stored page count. Returns 4, 8, or 16, and treats any other value as eight.
 * Does not change the page.
 */
function pageCountOf(value: unknown): 4 | 8 | 16 {
  if (value === 4 || value === 8 || value === 16) {
    return value;
  }

  return 8;
}

/**
 * Keeps sheet thickness between 0.08 mm and 0.3 mm, rounded to hundredths. A non-finite value
 * becomes 0.1.
 *
 * `value` is a thickness in millimetres. Returns a value between 0.08 and 0.3, rounded to
 * hundredths. A non-finite value becomes 0.1. Does not change the page.
 */
function clampThickness(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.1;
  }

  const clamped = Math.min(0.3, Math.max(0.08, value));
  return Math.round(clamped * 100) / 100;
}

/**
 * Shows this library's public id on the friends panel.
 *
 * `id` is this library's public id. Returns nothing. Writes the formatted id on the friends
 * panel.
 */
function showPublicId(id: string): void {
  friendsPublicId.textContent = formatPublicId(id);
}

/**
 * Builds the canonical document from the open title, page count, thickness, and paragraph.
 * Elegant and medieval faces are stored; the typed face is left out.
 *
 * Takes no parameters. Returns the canonical document from the open title, page count,
 * thickness, and paragraph, or null when it cannot be written. Elegant and medieval faces are
 * stored; the typed face is left out. Does not save.
 */
function currentCanonical(): string | null {
  const payload: Record<string, unknown> = {
    version: 1,
    title: titleInput.value,
    runningHead: book.runningHead,
    pageCount: selectedPageCount(),
    thicknessMm,
    blocks: blocksForSave(paragraphInput.value),
  };
  // The typed face is the default, so it is left out of the stored document.
  if (book.face === "elegant" || book.face === "medieval") {
    payload.face = book.face;
  }

  const written = canonicalize(JSON.stringify(payload));
  return written ? written.canonical : null;
}

/**
 * Returns the key already in memory, or shares the load that is already running, so callers do
 * not prepare the identity twice.
 *
 * Takes no parameters. Returns the key already in memory, or the shared load that is already
 * running. Callers do not prepare the identity twice. May load the key and start the inbox.
 */
async function ensureIdentity(): Promise<IdentityKeys | null> {
  if (identityKeys) {
    return identityKeys;
  }

  if (!identityTask) {
    // Share one in-flight load so two callers do not prepare the identity twice.
    identityTask = prepareIdentity().finally(() => {
      identityTask = null;
    });
  }

  return identityTask;
}

/**
 * Loads the key that belongs to the library on this desk. If there is no library yet, a key
 * from another library is not published here.
 *
 * Takes no parameters. Returns the key that belongs to the library on this desk, or null. If
 * there is no library yet, a key from another library is not published here. May show the
 * public id, load friends, and start the inbox.
 */
async function prepareIdentity(): Promise<IdentityKeys | null> {
  let local: IdentityKeys | null = null;
  try {
    local = await loadIdentity();
  } catch {
    fail("This browser could not open the key for these scrolls.");
    return null;
  }

  const remote = await fetch("/identity", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (remote.status === 404) {
    // No desk cookie, or this desk has no library yet. A key already in this
    // browser belongs to another library. Do not publish it here.
    return null;
  }

  if (!remote.ok) {
    fail("Something went wrong. Try again.");
    return null;
  }

  const body: unknown = await remote.json();
  const remoteId = isRecord(body) && typeof body.publicId === "string" ? barePublicId(body.publicId) : "";
  if (remoteId.length === 0) {
    fail("Something went wrong. Try again.");
    return null;
  }

  const stored = await loadIdentityFor(remoteId);
  const keys = stored ?? (local && local.publicId === remoteId ? local : null);
  // The signed-in library is the one named by the desk, not whichever key this browser last held.
  if (!keys) {
    showPublicId(remoteId);
    say(elsewhere);
    return null;
  }

  if (!local || local.publicId !== keys.publicId) {
    await saveIdentity(keys);
  }

  showPublicId(keys.publicId);
  identityKeys = keys;
  void loadFriends();
  beginInbox();
  return keys;
}

/**
 * Publishes this browser's encryption and signing keys. A fresh library is marked so the
 * server can reject a key that already exists.
 *
 * `keys` are this browser's keys, and `fresh` marks a new library so the server can reject a
 * key that already exists. Returns the keys when they were saved, or null. May show the public
 * id, load friends, and start the inbox.
 */
async function registerIdentity(keys: IdentityKeys, fresh = false): Promise<IdentityKeys | null> {
  const response = await fetch("/identity", {
    method: "PUT",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Quoin-Request": "1",
    },
    credentials: "same-origin",
    body: JSON.stringify({
      encPublicKey: encodeBase64Url(keys.encSpki),
      signPublicKey: encodeBase64Url(keys.signSpki),
      ...(fresh ? { fresh: true } : {}),
    }),
  });
  if (response.status === 409) {
    // A fresh library must not reuse a key the server already has.
    fail(fresh ? "A library with this key is already on this server." : elsewhere);
    return null;
  }

  if (!response.ok) {
    fail("This browser's key could not be saved.");
    return null;
  }

  showPublicId(keys.publicId);
  identityKeys = keys;
  void loadFriends();
  beginInbox();
  return keys;
}

/**
 * Opens a stored draft. An encrypted envelope is decrypted with this browser's key, or
 * reported locked when that fails. A plain envelope or document is read directly.
 *
 * `body` is a stored draft. Returns the book, "locked" when this browser cannot decrypt it, or
 * null. May load the identity. Does not change the page.
 */
async function openStored(body: unknown): Promise<Book | "locked" | null> {
  if (!isRecord(body)) {
    return null;
  }

  const envelope = readEnvelope(body.envelope);
  if (envelope) {
    const keys = await ensureIdentity();
    if (!keys) {
      return "locked";
    }

    try {
      const book = bookFromDocument(JSON.parse(await decryptEnvelope(envelope, keys)));
      return book ?? "locked";
    } catch {
      // A decrypt failure means this browser does not hold the key, not that the draft is gone.
      return "locked";
    }
  }

  if (isRecord(body.envelope) && Array.isArray(body.envelope.blocks)) {
    return bookFromDocument(body.envelope);
  }

  return bookFromDocument(body.document);
}

/**
 * Accepts a version-1 document and reads its fields. Any other version is ignored.
 *
 * `doc` is a stored document. Returns a version-1 book, or null for any other version. Does not
 * change the page.
 */
function bookFromDocument(doc: unknown): Book | null {
  if (!isRecord(doc) || doc.version !== 1) {
    return null;
  }

  return readDocument(doc);
}

/**
 * Copies title, running head, page count, thickness, face, and blocks from a loose document. A
 * block that is not an object rejects the document; a missing block list is an empty book.
 *
 * `doc` is a loose document. Returns title, running head, page count, thickness, face, and
 * blocks. A block that is not an object rejects the document; a missing block list is an empty
 * book. Does not change the page.
 */
function readDocument(doc: unknown): Book | null {
  if (!isRecord(doc)) {
    return null;
  }

  const title = typeof doc.title === "string" ? doc.title : "";
  const runningHead = typeof doc.runningHead === "string" ? doc.runningHead : "";
  const pageCount = pageCountOf(doc.pageCount);
  const thickness = typeof doc.thicknessMm === "number" ? doc.thicknessMm : 0.1;
  const face = faceOf(doc.face);
  // A missing block list is an empty book, not a rejected document.
  if (!Array.isArray(doc.blocks)) {
    return {
      version: 1,
      title,
      runningHead,
      pageCount,
      thicknessMm: thickness,
      face,
      blocks: [],
    };
  }

  const blocks: LooseBlock[] = [];
  for (const block of doc.blocks) {
    if (!isRecord(block)) {
      return null;
    }

    blocks.push(block);
  }

  return {
    version: 1,
    title,
    runningHead,
    pageCount,
    thicknessMm: thickness,
    face,
    blocks,
  };
}

/**
 * Makes a short random id so a new paragraph can be saved without colliding with blocks
 * already on the scroll.
 *
 * Takes no parameters. Returns a short random id for a new paragraph. Does not change the page.
 */
function newBlockId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }

  return "blk_" + hex;
}

/**
 * Appends an element with textContent, so page copy is not parsed as HTML.
 *
 * `parent` is the host, `tag` the element name, `className` the class, and `text` the copy.
 * Returns nothing. Appends the element with textContent, so the copy is not parsed as HTML.
 */
function addText(parent: HTMLElement, tag: string, className: string, text: string): void {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
}

/**
 * Fills a leaf with its page number, the book title on page one, and the blocks that belong on
 * that page.
 *
 * `leaf` is the page host and `page` is the page number. Returns nothing. Fills the leaf with
 * its folio, the book title on page one, and the blocks that belong on that page.
 */
function fillPage(leaf: HTMLElement, page: number): void {
  const folio = document.createElement("span");
  folio.className = "folio";
  folio.textContent = String(page);
  leaf.append(folio);

  const body = document.createElement("div");
  body.className = "page-body";
  if (page === 1 && book.title.length > 0) {
    addText(body, "h1", "page-title", book.title);
  }

  for (const block of book.blocks) {
    if (block.page !== page) {
      continue;
    }
    // Each leaf only draws the blocks that belong on that page.

    if (block.kind === "title" && typeof block.text === "string") {
      addText(body, "h2", "block-title", block.text);
    } else if (block.kind === "paragraph" && typeof block.text === "string") {
      addText(body, "p", "paragraph", block.text);
    } else if (block.kind === "figure") {
      const caption = typeof block.caption === "string" ? block.caption : "";
      const plate = typeof block.plate === "string" ? block.plate : "";
      appendPlate(body, plate, caption);
    }
  }

  leaf.append(body);
}

/**
 * Builds a left or right page leaf and fills it for a press spread.
 *
 * `page` is the page number and `edge` is left or right. Returns a filled leaf for a press
 * spread. Does not attach it to the press.
 */
function makeLeaf(page: number, edge: "left" | "right"): HTMLElement {
  const leaf = document.createElement("article");
  leaf.className = "leaf leaf-" + edge;
  leaf.setAttribute("aria-label", "Page " + String(page));
  fillPage(leaf, page);
  return leaf;
}

/**
 * Shows the current sheet thickness in millimetres beside the press controls.
 *
 * Takes no parameters. Returns nothing. Writes the current sheet thickness in millimetres
 * beside the press controls.
 */
function showShift(): void {
  shiftValue.textContent = thicknessMm.toFixed(2) + " mm";
}

/**
 * Rebuilds the nested spreads for the current side, each with the gutter shift for its sheet.
 *
 * Takes no parameters. Returns nothing. Rebuilds the nested spreads for the current side, each
 * with the gutter shift for its sheet, and updates the thickness label.
 */
function renderPress(): void {
  const pageCount = selectedPageCount();
  const sheets = sheetsFor(pageCount);
  const next = document.createDocumentFragment();
  for (const spreadSheet of sheets) {
    // The back of a sheet is a different pair of pages from the front.
    const pair = side === "front" ? spreadSheet.front : spreadSheet.back;
    const spread = document.createElement("div");
    spread.className = "spread";
    spread.dataset.sheet = String(spreadSheet.sheet);
    const shift = shiftMm(spreadSheet.sheet, thicknessMm);
    spread.style.setProperty("--shift-mm", shift.toFixed(4));
    spread.append(makeLeaf(pair.left, "left"), makeLeaf(pair.right, "right"));
    next.append(spread);
  }

  press.replaceChildren(next);
  press.setAttribute("aria-label", side === "front" ? "Front spreads" : "Back spreads");
  showShift();
}

/**
 * Builds one bound page. When that sheet has no gutter shift, the shift variable is cleared so
 * the page does not keep a press offset.
 *
 * `pageNumber` is the bound page. Returns that page. When the sheet has no gutter shift, the
 * shift variable is cleared so the page does not keep a press offset. Does not attach the page
 * to the reader.
 */
function buildReaderPage(pageNumber: number): HTMLElement {
  const page = document.createElement("article");
  page.className = "reader-page";
  page.setAttribute("aria-label", "Page " + String(pageNumber));
  fillPage(page, pageNumber);
  // Bound pages do not take the press gutter shift.
  const sheetIndex = held ? held.press.sheet : pressSheet;
  if (readerShiftMm(sheetIndex) === 0) {
    page.style.removeProperty("--shift-mm");
  }

  return page;
}

/**
 * Drops any page turn still in flight and shows the current reader page, clamped to the book.
 *
 * Takes no parameters. Returns nothing. Drops any page turn still in flight and shows the
 * current reader page, clamped to the book.
 */
function renderReader(): void {
  flipToken += 1;
  turning = false;
  const count = selectedPageCount();
  readerPage = clampPage(readerPage, count);
  reader.replaceChildren(buildReaderPage(readerPage));
  reader.setAttribute("aria-label", "Page " + String(readerPage) + " of " + String(count));
}

/**
 * Turns to another page. Reduced motion jumps there; otherwise the leaf flips, and a newer
 * turn abandons an older one.
 *
 * `to` is the destination page. Returns nothing. Reduced motion jumps there; otherwise the leaf
 * flips, and a newer turn abandons an older one.
 */
function turnReader(to: number): void {
  const count = selectedPageCount();
  const dest = clampPage(to, count);
  if (dest === readerPage || turning) {
    return;
  }

  // A turn already in flight finishes before another starts.

  if (prefersReducedMotion()) {
    readerPage = dest;
    renderReader();
    return;
  }

  const forward = dest > readerPage;
  const token = ++flipToken;
  turning = true;
  const spread = document.createElement("div");
  spread.className = "reader-spread";
  const under = buildReaderPage(forward ? dest : readerPage);
  const leaf = buildReaderPage(forward ? readerPage : dest);
  leaf.classList.add("flip-leaf");
  spread.append(under, leaf);
  reader.replaceChildren(spread);
  if (!forward) {
    // A backward turn starts from the flipped side so the leaf can swing shut.
    leaf.classList.add("is-instant");
    leaf.style.transform = "rotateY(-180deg)";
  }

  window.setTimeout(() => {
    if (token !== flipToken) {
      return;
    }

    leaf.classList.remove("is-instant");
    void leaf.offsetWidth;
    leaf.style.transform = forward ? "rotateY(-180deg)" : "rotateY(0deg)";
  }, 20);
  window.setTimeout(() => {
    if (token !== flipToken) {
      return;
    }

    turning = false;
    readerPage = dest;
    renderReader();
  }, 740);
}

/**
 * Reports whether the bound reader is the surface on screen.
 *
 * Takes no parameters. Returns whether the bound reader is the surface on screen. Does not
 * change the page.
 */
function readerIsOpen(): boolean {
  return readerVisible;
}

/**
 * Reads the system reduced-motion setting so folds and page turns can skip their animation.
 *
 * Takes no parameters. Returns whether the system asks for reduced motion, so folds and page
 * turns can skip their animation. Does not change the page.
 */
function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Labels the side control Front or Back to match the press, and marks Back when that side is
 * showing.
 *
 * Takes no parameters. Returns nothing. Labels the side control Front or Back to match the
 * press, and marks Back when that side is showing.
 */
function updateSideButton(): void {
  sideButton.textContent = side === "front" ? "Front" : "Back";
  sideButton.setAttribute("aria-pressed", side === "back" ? "true" : "false");
}

/**
 * Labels the fold control Fold or Unfold to match whether the reader is open.
 *
 * Takes no parameters. Returns nothing. Labels the fold control Fold or Unfold to match whether
 * the reader is open.
 */
function updateFoldButton(): void {
  const open = readerIsOpen();
  foldLabel.textContent = open ? "Unfold" : "Fold";
  foldButton.setAttribute("aria-pressed", open ? "true" : "false");
}

/**
 * Marks the press and the sheet as folding while a fold is underway.
 *
 * `active` is whether a fold is underway. Returns nothing. Marks the press and the sheet as
 * folding.
 */
function setFolding(active: boolean): void {
  press.classList.toggle("is-folding", active);
  sheet.classList.toggle("is-folding", active);
}

/**
 * Remembers the sheet and side being folded, and points the reader at the page that fold
 * opens.
 *
 * Takes no parameters. Returns nothing. Remembers the sheet and side being folded, and points
 * the reader at the page that fold opens. A fold already held is left alone.
 */
function ensureHeld(): void {
  if (held) {
    return;
  }

  // Sheet 0 is the outer sheet of the nested stack.
  held = foldPress({ sheet: pressSheet, side });
  readerPage = held.page;
}

/**
 * Invalidates the fold animation in flight and clears its fallback timer.
 *
 * Takes no parameters. Returns nothing. Invalidates the fold animation in flight and clears its
 * fallback timer.
 */
function cancelAnimation(): void {
  animToken += 1;
  animating = false;
  if (settleTimer !== 0) {
    window.clearTimeout(settleTimer);
    settleTimer = 0;
  }
}

/**
 * Paints the fold at its current progress: a flat press, a sheet mid-fold, or the open reader.
 *
 * Takes no parameters. Returns nothing. Paints the fold at its current progress: a flat press,
 * a sheet mid-fold, or the open reader.
 */
function showFoldFrame(): void {
  const wasOpen = readerVisible;
  // Fully shut is a flat press; fully open is the bound reader.
  if (foldProgress <= 0) {
    readerVisible = false;
    setFolding(false);
    press.style.removeProperty("--fold");
    reader.hidden = true;
    press.hidden = false;
    if (wasOpen) {
      renderPress();
    }

    updateFoldButton();
    return;
  }

  press.style.setProperty("--fold", foldProgress.toFixed(4));
  const open = foldProgress >= 1;
  setFolding(!open);
  readerVisible = open;
  reader.hidden = !open;
  press.hidden = open;
  if (open) {
    renderReader();
  } else if (wasOpen) {
    renderPress();
  }

  updateFoldButton();
}

/**
 * Finishes a fold. Fully open shows the reader, fully shut returns to the sheet and restores
 * its side, and a stop in between stays mid-fold.
 *
 * Takes no parameters. Returns nothing. Finishes a fold. Fully open shows the reader, fully
 * shut returns to the sheet and restores its side, and a stop in between stays mid-fold.
 */
function applySettled(): void {
  animating = false;
  if (foldProgress >= 1) {
    foldProgress = 1;
    readerVisible = true;
    setFolding(false);
    press.classList.toggle("is-instant", prefersReducedMotion());
    setView("reader");
    renderReader();
  } else if (foldProgress <= 0) {
    foldProgress = 0;
    if (held) {
      const place = unfoldPress(held);
      pressSheet = place.sheet;
      side = place.side;
      held = null;
    }

    updateSideButton();
    readerVisible = false;
    setFolding(false);
    press.classList.toggle("is-instant", prefersReducedMotion());
    press.style.removeProperty("--fold");
    setView("sheet");
    renderPress();
  } else {
    // A stop between the ends stays mid-fold on the sheet.
    readerVisible = false;
    setFolding(true);
    press.classList.add("is-instant");
    press.style.setProperty("--fold", foldProgress.toFixed(4));
    setView("sheet");
    press.hidden = false;
    reader.hidden = true;
  }

  updateFoldButton();
}

/**
 * Animates the fold fully open when asked to open, and fully shut otherwise. Reduced motion,
 * or a fold already there, snaps to that end.
 *
 * `target` is 1 to open and 0 to shut. Returns nothing. Animates the fold to that end. Reduced
 * motion, or a fold already there, snaps instead.
 */
function animateTo(target: number): void {
  const next = target >= 1 ? 1 : 0;
  if (prefersReducedMotion() || Math.abs(foldProgress - next) < 0.001) {
    cancelAnimation();
    foldProgress = next;
    applySettled();
    return;
  }

  const token = ++animToken;
  if (settleTimer !== 0) {
    window.clearTimeout(settleTimer);
    settleTimer = 0;
  }

  animating = true;
  readerVisible = false;
  reader.hidden = true;
  press.hidden = false;
  setFolding(true);
  press.classList.add("is-instant");
  press.style.setProperty("--fold", foldProgress.toFixed(4));
  void press.offsetWidth;
  // Drop the instant class after a layout so the next fold change can animate.
  press.classList.remove("is-instant");

  /**
   * Settles the fold when the press transform ends. Events from other elements, or from a fold
   * that was replaced, are ignored.
   *
   * `event` is the transition that ended. Returns nothing. Settles the fold when the press
   * transform ends. Events from other elements, or from a fold that was replaced, are ignored.
   */
  const finish = (event: TransitionEvent): void => {
    if (event.target !== press || event.propertyName !== "transform" || token !== animToken) {
      return;
    }

    press.removeEventListener("transitionend", finish);
    if (settleTimer !== 0) {
      window.clearTimeout(settleTimer);
      settleTimer = 0;
    }

    foldProgress = next;
    applySettled();
  };

  press.addEventListener("transitionend", finish);
  settleTimer = window.setTimeout(() => {
    if (token !== animToken) {
      return;
    }

    // The fallback timer settles the fold if transitionend never fires.

    press.removeEventListener("transitionend", finish);
    settleTimer = 0;
    foldProgress = next;
    applySettled();
  }, 1200);
  press.style.setProperty("--fold", next.toFixed(4));
}

/**
 * Repaints the press or the reader for the current view. The book, the closed cover, and a
 * proof leave the sheet hidden.
 *
 * Takes no parameters. Returns nothing. Repaints the press or the reader for the current view.
 * The book, the closed cover, and a proof leave the sheet hidden.
 */
function redraw(): void {
  if (view === "book" || view === "closed") {
    renderPress();
    updateFoldButton();
    return;
  }

  // The book and the closed cover keep the press painted underneath, but hidden.

  if (view === "proof") {
    updateFoldButton();
    return;
  }

  renderPress();
  if (animating) {
    updateFoldButton();
    return;
  }

  if (view === "reader" || readerVisible) {
    renderReader();
    press.hidden = true;
    reader.hidden = false;
    setFolding(false);
    updateFoldButton();
    return;
  }

  if (foldProgress <= 0) {
    reader.hidden = true;
    press.hidden = view !== "sheet";
    setFolding(false);
    readerVisible = false;
  } else {
    reader.hidden = true;
    press.hidden = false;
    setFolding(true);
    press.classList.add("is-instant");
    press.style.setProperty("--fold", foldProgress.toFixed(4));
    readerVisible = false;
  }

  updateFoldButton();
}

/**
 * Clamps a fold amount to the closed-to-open range.
 *
 * `value` is a fold amount. Returns it clamped to the closed-to-open range. Does not change the
 * page.
 */
function clamp01(value: number): number {
  if (value < 0) {
    return 0;
  }

  if (value > 1) {
    return 1;
  }

  return value;
}

/**
 * Starts a pointer drag that folds the sheet. A proof page, a non-primary button, or a drag
 * already running is ignored.
 *
 * `event` is the pointer, `capture` is the element that holds the pointer, and `fromButton` is
 * whether the fold button started it. Returns nothing. Starts a fold drag. A proof page, a
 * non-primary button, or a drag already running is ignored.
 */
function beginScrub(event: PointerEvent, capture: HTMLElement, fromButton: boolean): void {
  if (view !== "sheet" || proofToken() || event.button !== 0 || scrub) {
    return;
  }

  // Folding only starts on the sheet, with the primary button, and not during a proof.

  scrub = {
    pointerId: event.pointerId,
    startX: event.clientX,
    origin: foldProgress,
    moved: false,
    fromButton,
  };
  capture.setPointerCapture(event.pointerId);
}

/**
 * Drives the fold from horizontal movement after a short dead zone, so a click is not treated
 * as a drag.
 *
 * `event` is the pointer move. Returns nothing. Drives the fold from horizontal movement after
 * a short dead zone, so a click is not treated as a drag.
 */
function moveScrub(event: PointerEvent): void {
  if (!scrub || event.pointerId !== scrub.pointerId) {
    return;
  }

  const dx = event.clientX - scrub.startX;
  if (!scrub.moved && Math.abs(dx) < 6) {
    return;
  }

  // A short move is still a click, not a fold drag.

  if (!scrub.moved) {
    scrub.moved = true;
    if (scrub.fromButton) {
      ignoreFoldClick = true;
    }

    cancelAnimation();
    ensureHeld();
    press.classList.add("is-instant");
  }

  const width = sheet.getBoundingClientRect().width || 1;
  foldProgress = clamp01(scrub.origin - dx / width);
  showFoldFrame();
}

/**
 * Settles the fold when the pointer is released. A click that never crossed the dead zone is
 * left for the button.
 *
 * `event` is the pointer release. Returns nothing. Settles the fold. A click that never crossed
 * the dead zone is left for the button.
 */
function endScrub(event: PointerEvent): void {
  if (!scrub || event.pointerId !== scrub.pointerId) {
    return;
  }

  const moved = scrub.moved;
  scrub = null;
  if (!moved) {
    return;
  }

  // A drag that almost reached an end snaps shut or open.
  if (foldProgress >= 0.999) {
    foldProgress = 1;
  } else if (foldProgress <= 0.001) {
    foldProgress = 0;
  }

  applySettled();
  window.setTimeout(() => {
    ignoreFoldClick = false;
  }, 0);
}

/**
 * Listens for a fold drag. The press cancels the browser's own drag; the fold button does not,
 * so a plain click can still toggle the fold.
 *
 * `target` is the press or the fold button, and `fromButton` is whether that target is the
 * button. Returns nothing. Listens for a fold drag. The press cancels the browser's own drag;
 * the fold button does not, so a plain click can still toggle the fold.
 */
function bindScrub(target: HTMLElement, fromButton: boolean): void {
  target.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) {
      return;
    }

    if (!fromButton) {
      // The press cancels the browser drag; the fold button still needs a click.
      event.preventDefault();
    }

    beginScrub(event, target, fromButton);
  });
  target.addEventListener("pointermove", moveScrub);
  target.addEventListener("pointerup", endScrub);
  target.addEventListener("pointercancel", endScrub);
}

/**
 * Installs a saved book on the desk, clears any held letter, and fills the title, page count,
 * thickness, and first paragraph. Paints that scroll on the shared page so the table does not
 * keep the previous words.
 *
 * `next` is the saved book. Returns nothing. Installs it on the desk, clears any held letter,
 * fills the title, page count, thickness, and first paragraph, and paints that scroll on the
 * shared page.
 */
function applyBook(next: Book): void {
  heldScroll = null;
  book = {
    version: 1,
    title: next.title,
    runningHead: next.runningHead,
    pageCount: next.pageCount,
    thicknessMm: next.thicknessMm,
    face: next.face,
    blocks: next.blocks.map((block) => ({ ...block })),
  };
  applyFace(book.face);
  thicknessMm = clampThickness(book.thicknessMm);
  sourceBlocks = book.blocks.map((block) => ({ ...block }));
  // Keep a copy of the saved blocks so a later save can rewrite only the edited paragraph.
  titleInput.value = book.title;
  pageCountInput.value = String(book.pageCount);
  thicknessInput.value = thicknessMm.toFixed(2);
  const paragraph = sourceBlocks.find(
    (block) =>
      block.kind === "paragraph"
      && block.page === 1
      && typeof block.id === "string"
      && typeof block.text === "string",
  );
  paragraphId = paragraph && typeof paragraph.id === "string" ? paragraph.id : "";
  const paragraphText = paragraph && typeof paragraph.text === "string" ? paragraph.text : "";
  paragraphInput.value = paragraphText;
  readerPage = clampPage(readerPage, book.pageCount);
  redraw();
  growParagraph();
  paintHallInk();
}

/**
 * Reads the page-count menu as 4, 8, or 16.
 *
 * Takes no parameters. Returns the page-count menu as 4, 8, or 16. Does not change the page.
 */
function selectedPageCount(): 4 | 8 | 16 {
  return pageCountOf(Number(pageCountInput.value));
}

/**
 * Returns a copy of the blocks with the edited paragraph written in. Blank text removes that
 * paragraph; text with no paragraph yet appends one.
 *
 * `text` is the edited paragraph. Returns a copy of the blocks with that paragraph written in.
 * Blank text removes the paragraph; text with no paragraph yet appends one. Does not save.
 */
function blocksForSave(text: string): LooseBlock[] {
  const next = sourceBlocks.map((block) => ({ ...block }));
  const index = next.findIndex((block) => block.id === paragraphId && block.kind === "paragraph");
  if (text.length === 0) {
    // Blank writing removes the paragraph instead of storing an empty block.
    if (index >= 0) {
      next.splice(index, 1);
    }

    return next;
  }

  if (index >= 0) {
    next[index] = { ...next[index], kind: "paragraph", page: 1, text };
    return next;
  }

  next.push({ id: newBlockId(), kind: "paragraph", page: 1, text });
  return next;
}

/**
 * Encrypts the open scroll to this library's key, stores it on the draft in the hash, and
 * reloads that copy so the desk matches the server.
 *
 * Takes no parameters. Returns true when the open scroll was stored. Encrypts it to this
 * library's key, stores it on the draft in the hash, and reloads that copy so the desk matches
 * the server.
 */
async function save(): Promise<boolean> {
  const id = draftIdFromHash();
  if (!id) {
    fail("Something went wrong. Try again.");
    return false;
  }

  const canonical = currentCanonical();
  if (!canonical) {
    fail("That scroll could not be saved.");
    return false;
  }

  const keys = await ensureIdentity();
  if (!keys) {
    return false;
  }

  const envelope = await encryptFor(canonical, [{ publicId: keys.publicId, publicKey: keys.encPublicKey }]);
  const response = await fetch("/drafts/" + id, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "X-Quoin-Request": "1",
    },
    credentials: "same-origin",
    body: JSON.stringify(envelope),
  });
  if (!response.ok) {
    fail("That scroll could not be saved.");
    return false;
  }

  const saved = await openStored(await response.json());
  if (saved === "locked") {
    say(elsewhere);
    return false;
  }

  // Reload the stored copy so the desk matches what the server kept.

  if (!saved) {
    fail("Something went wrong. Try again.");
    return false;
  }

  applyBook(saved);
  return true;
}

/**
 * Takes the writing capture off the page and tells the hall that writing has stopped.
 *
 * Takes no parameters. Returns nothing. Takes the writing capture off the page and tells the
 * hall that writing has stopped.
 */
function hideWriting(): void {
  volume.classList.remove("is-capture");
  openBook.hidden = true;
  hall.setWriting(false);
}

/**
 * Paints the title and body the hall should show. An append keeps the original letter and
 * places the caret in the draft; other held letters compose earlier additions after the
 * current text.
 *
 * Takes no parameters. Returns nothing. Paints the title and body the hall should show. An
 * append keeps the original letter and places the caret in the draft; other held letters
 * compose earlier additions after the current text.
 */
function paintHallInk(): void {
  const titleFocused = document.activeElement === titleInput;
  const bodyFocused = document.activeElement === paragraphInput;
  let shownTitle = titleInput.value;
  let shownBody = paragraphInput.value;
  let caret = (titleFocused ? titleInput : paragraphInput).selectionStart ?? shownBody.length;
  let field: "title" | "body" = titleFocused ? "title" : "body";
  if (heldScroll && heldScroll.permission === "append") {
    // An append keeps the original letter and writes the new words after it.
    const composed = composeLetter(heldScroll.originalBody, heldScroll.additions, paragraphInput.value);
    shownTitle = heldScroll.originalTitle;
    shownBody = composed.body;
    caret = composed.draftStart + (paragraphInput.selectionStart ?? paragraphInput.value.length);
    field = "body";
  } else if (heldScroll && heldScroll.additions.length > 0) {
    const composed = composeLetter(paragraphInput.value, heldScroll.additions, null);
    shownTitle = titleInput.value;
    shownBody = composed.body;
    caret = paragraphInput.selectionStart ?? 0;
  }

  scrollRead.textContent = shownTitle.length > 0 ? shownTitle + "\n" + shownBody : shownBody;
  hall.setInk(shownTitle, shownBody, caret, field, titleFocused || bodyFocused, inkFace(book.face));
}

/**
 * Shows the controls that belong to the current hall view, sign-in state, and seal or delivery
 * step. Once the gate is hidden, leftover create and sign-in copy is cleared.
 *
 * Takes no parameters. Returns nothing. Shows the controls that belong to the current hall
 * view, sign-in state, and seal or delivery step. Once the gate is hidden, leftover create and
 * sign-in copy is cleared.
 */
function syncBar(): void {
  if (proofToken()) {
    editor.hidden = true;
    newScrollButton.hidden = true;
    return;
  }

  // A proof link is not the desk, so the writing chrome stays off.

  const place = hall.view();
  const signedIn = gate.hidden;
  document.body.dataset.place = place;
  const letterOpen = heldScroll !== null;
  document.body.dataset.scroll = letterOpen || (hall.hasScroll() && (place === "table" || place === "page")) ? "1" : "0";
  document.body.dataset.empty = place === "table" && !hall.hasScroll() ? "1" : "0";
  document.body.dataset.desk = "0";
  document.body.dataset.signed = signedIn ? "1" : "0";
  // Once signed in, never leave the gate create/sign-in chrome or signed-out prompt visible.
  if (signedIn) {
    gate.hidden = true;
    const gateCopy = /create a library|sign in at the front door|click the front door/i;
    if (gateCopy.test(state.textContent ?? "")) {
      say("");
    }
  }
  if (restorePhrase.parentElement !== signInMore) {
    signInMore.append(restorePhrase, restoreKeys, unlockPasskey);
  }
  const choosing = hall.choosingShelf();
  hallBack.hidden = hideBack(place, choosing);
  hallBack.title = choosing ? "Put it back on the table" : place === "page" ? "Look up from the scroll" : "Step back";
  const writing = letterOpen || ((place === "table" || place === "page") && hall.hasScroll() && !tableSealed && sealStep === "");
  document.body.dataset.scroll = writing ? "1" : "0";
  newScrollButton.hidden = document.body.dataset.empty !== "1" || sealStep !== "";
  namePanel.hidden = sealStep !== "name";
  const held = deliveryHold
    ? holdActions({
      permission: deliveryHold.permission,
      owner: deliveryHold.owner,
      edited: deliveryHold.edited,
      inCabin: true,
    })
    : null;
  sealedActions.hidden = sealStep !== "after" && !held;
  moveShelfButton.hidden = held ? !held.store : false;
  sendRavenButton.hidden = held ? true : false;
  deliveryEdit.hidden = !held?.edit;
  deliveryDelete.hidden = !held?.delete;
  if (held) {
    sendBackButton.hidden = !held.sendBack;
    document.body.dataset.editable = held.fonts ? "1" : "0";
    sealButton.hidden = true;
  } else {
    document.body.dataset.editable = "1";
    sealButton.hidden = false;
  }
  if (sealStep !== "send") {
    sendPanel.hidden = true;
  }

  editor.hidden = !writing;
  if (!writing) {
    if (proofRoot.hidden) {
      hideWriting();
    }

    // A proof still on screen keeps its own surface; otherwise writing stops.

    return;
  }

  if (proofRoot.hidden && arrival.hidden) {
    showWriting();
  }
}

/**
 * Opens the book for writing and paints its ink, unless a proof or an arrival is covering the
 * desk.
 *
 * Takes no parameters. Returns nothing. Opens the book for writing and paints its ink, unless a
 * proof or an arrival is covering the desk.
 */
function showWriting(): void {
  if (!proofRoot.hidden || !arrival.hidden) {
    return;
  }

  // A proof or an arrival covers the desk, so writing stays closed.

  volume.hidden = false;
  volume.classList.add("is-capture");
  openBook.hidden = false;
  setView("book");
  paintHallInk();
}

/**
 * Checks that a value is a page count the desk can bind: 4, 8, or 16.
 *
 * `value` is a stored page count. Returns true for 4, 8, or 16. Does not change the page.
 */
function isPageCount(value: unknown): value is 4 | 8 | 16 {
  return value === 4 || value === 8 || value === 16;
}

/**
 * Parses one sealed block. A figure needs a caption and a plate; a title or a paragraph needs
 * text.
 *
 * `value` is one sealed block. Returns the parsed block, or null. A figure needs a caption and
 * a plate; a title or a paragraph needs text. Does not change the page.
 */
function readProofBlock(value: unknown): ProofBlock | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.kind !== "string" || typeof value.page !== "number") {
    return null;
  }

  if (value.kind === "figure") {
    // A figure is a plate and a caption, not body text.
    return typeof value.caption === "string" && typeof value.plate === "string"
      ? { id: value.id, kind: value.kind, page: value.page, text: "", caption: value.caption, plate: value.plate }
      : null;
  }

  if ((value.kind !== "title" && value.kind !== "paragraph") || typeof value.text !== "string") {
    return null;
  }

  return { id: value.id, kind: value.kind, page: value.page, text: value.text, caption: "", plate: "" };
}

/**
 * Reads a 32-byte proof key from the URL hash. A missing or wrong-length hash is not a key.
 *
 * Takes no parameters. Returns a 32-byte proof key from the URL hash, or null when the hash is
 * missing or the wrong length. Does not change the page.
 */
function linkKeyFromHash(): Uint8Array | null {
  const raw = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : "";
  if (raw.length === 0) {
    return null;
  }

  try {
    const key = base64UrlDecode(raw);
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
  // The proof key is 32 bytes; anything else is not a key.
}

/**
 * Decrypts one comment with the link key and keeps it only when its range still fits the
 * sealed text.
 *
 * `value` is one stored comment, `linkKey` is the proof key, and `plain` is the sealed text.
 * Returns the comment when it decrypts and its range still fits, otherwise null. Does not
 * change the page.
 */
async function readProofMark(value: unknown, linkKey: Uint8Array, plain: string): Promise<ProofMark | null> {
  if (!isRecord(value) || typeof value.id !== "string") {
    return null;
  }

  const envelope = readLinkEnvelope(value.envelope);
  if (!envelope) {
    return null;
  }

  let text = "";
  try {
    text = await decryptWithKey(envelope, linkKey);
  } catch {
    return null;
  }

  let mark: unknown;
  try {
    mark = JSON.parse(text);
  } catch {
    return null;
  }

  if (!isRecord(mark)
    || typeof mark.blockId !== "string"
    || typeof mark.kind !== "string"
    || typeof mark.body !== "string"
    || typeof mark.rangeStart !== "number"
    || typeof mark.rangeEnd !== "number"
    || (mark.label !== undefined && mark.label !== null && typeof mark.label !== "string")) {
    return null;
  }

  if (!markFits(plain, { blockId: mark.blockId, rangeStart: mark.rangeStart, rangeEnd: mark.rangeEnd })) {
    return null;
  }

  // A comment whose range no longer sits on the sealed text is dropped.

  return {
    id: value.id,
    blockId: mark.blockId,
    kind: mark.kind,
    body: mark.body,
    label: typeof mark.label === "string" ? mark.label : "",
  };
}

/**
 * Decrypts a proof with the hash key and checks the content hash. On a match it keeps the
 * plaintext and key for a later comment, and returns the book plus comments that still fit.
 *
 * `body` is the proof payload. Returns the book plus comments that still fit, or null. On a
 * match it keeps the plaintext and key for a later comment. Does not draw the proof.
 */
async function readSealed(body: unknown): Promise<SealedBook | null> {
  if (!isRecord(body) || !Array.isArray(body.marks)) {
    return null;
  }

  const linkKey = linkKeyFromHash();
  if (!linkKey) {
    return null;
  }

  const envelope = readLinkEnvelope(body.document);
  if (!envelope || typeof body.contentHash !== "string") {
    return null;
  }

  let plain = "";
  try {
    plain = await decryptWithKey(envelope, linkKey);
  } catch {
    return null;
  }

  const hash = await sha256Hex(new TextEncoder().encode(plain));
  if (hash !== body.contentHash) {
    return null;
  }

  // The hash must match, or the decrypted text is not the sealed scroll.

  let parsedDoc: unknown;
  try {
    parsedDoc = JSON.parse(plain);
  } catch {
    return null;
  }

  if (!isRecord(parsedDoc)) {
    return null;
  }

  proofPlain = plain;
  proofKey = linkKey;
  const doc = parsedDoc;
  const rawBlocks = doc.blocks;
  if (!isPageCount(doc.pageCount)
    || typeof doc.title !== "string"
    || typeof doc.runningHead !== "string"
    || !Array.isArray(rawBlocks)) {
    return null;
  }

  const blocks: ProofBlock[] = [];
  for (const block of rawBlocks) {
    const parsed = readProofBlock(block);
    if (!parsed) {
      return null;
    }

    blocks.push(parsed);
  }

  const marks: ProofMark[] = [];
  for (const mark of body.marks) {
    const parsed = await readProofMark(mark, linkKey, plain);
    if (!parsed) {
      continue;
    }

    // One bad comment is skipped; the rest of the proof still opens.
    marks.push(parsed);
  }

  return {
    title: doc.title,
    runningHead: doc.runningHead,
    pageCount: doc.pageCount,
    face: faceOf(doc.face),
    blocks,
    marks,
  };
}

/**
 * Fills the comment-target menu from the sealed blocks and keeps the current choice when it is
 * still listed. An empty book disables the form.
 *
 * `blocks` are the sealed blocks. Returns nothing. Fills the comment-target menu and keeps the
 * current choice when it is still listed. An empty book disables the form.
 */
function fillMarkBlocks(blocks: ProofBlock[]): void {
  const previous = markBlock.value;
  markBlock.replaceChildren();
  // Keep the previous choice if that block is still on the proof.
  for (const block of blocks) {
    const option = document.createElement("option");
    option.value = block.id;
    const preview = block.kind === "figure" ? block.caption : block.text;
    const clipped = preview.length > 24 ? preview.slice(0, 24) : preview;
    option.textContent = clipped.length > 0 ? clipped : block.kind;
    // A long block is shortened so the menu stays readable.
    markBlock.append(option);
  }

  if (previous.length > 0) {
    for (let i = 0; i < markBlock.options.length; i++) {
      const option = markBlock.options.item(i);
      if (option && option.value === previous) {
        markBlock.value = previous;
        break;
      }
    }
  }

  const none = blocks.length === 0;
  markBlock.disabled = none;
  markKind.disabled = none;
  markLabel.disabled = none;
  markBody.disabled = none;
  markSubmit.disabled = none;
}

/**
 * Draws the sealed writing as one scroll, with each comment under its block, and refreshes the
 * comment targets. Page numbers stay off this view.
 *
 * `sealed` is the opened proof. Returns nothing. Draws the sealed writing as one scroll, with
 * each comment under its block, and refreshes the comment targets. Page numbers stay off this
 * view.
 */
function renderProof(sealed: SealedBook): void {
  // One scroll. textContent only. No page numbers on the screen.
  applyFace(sealed.face);
  proofBlocks = sealed.blocks;
  const article = document.createElement("article");
  article.className = "proof-scroll";
  article.setAttribute("aria-label", "Sealed text");
  if (sealed.title.length > 0) {
    addText(article, "h1", "page-title", sealed.title);
  }

  for (const block of sealed.blocks) {
    if (block.kind === "figure") {
      appendPlate(article, block.plate, block.caption);
    } else {
      const host = document.createElement(block.kind === "title" ? "h2" : "p");
      if (block.kind === "title") {
        host.className = "block-title";
        host.textContent = block.text;
      } else {
        host.className = "paragraph";
        host.textContent = block.text;
      }

      article.append(host);
    }

    for (const mark of sealed.marks) {
      if (mark.blockId !== block.id) {
        continue;
      }

      const note = document.createElement("p");
      note.className = "proof-note";
      // Each comment sits under the block it belongs to.
      const prefix = mark.label.length > 0 ? mark.label + ". " : "";
      note.textContent = prefix + mark.body;
      article.append(note);
    }
  }

  proofRoot.replaceChildren(article);
  fillMarkBlocks(sealed.blocks);
}

/**
 * Names the session entry that remembers a proof link has already played its arrival.
 *
 * `token` is the proof token. Returns the session entry that remembers this link has already
 * played its arrival. Does not change storage.
 */
function arrivalKey(token: string): string {
  return "quoin-arrival:" + token;
}

/**
 * Loads a sealed proof, plays the raven arrival the first time this tab sees it, and opens the
 * comment form when the text can be read.
 *
 * `token` is the proof token. Returns nothing. Loads the sealed proof, plays the raven arrival
 * the first time this tab sees it, and opens the comment form when the text can be read.
 */
async function openProof(token: string): Promise<void> {
  editor.hidden = true;
  proofLink.hidden = true;
  gate.hidden = true;
  drafts.hidden = true;
  volume.hidden = false;
  volume.classList.remove("is-capture");
  proofForm.hidden = true;
  arrival.hidden = true;
  setView("proof");
  const response = await fetch("/p/" + encodeURIComponent(token), {
    headers: { Accept: "application/json" },
  });
  if (response.status === 404) {
    proofRoot.replaceChildren();
    proofForm.hidden = true;
    say("This link is off, or it has expired.");
    return;
  }

  if (!response.ok) {
    proofForm.hidden = true;
    say("Something went wrong. Try again.");
    return;
  }

  const sealed = await readSealed(await response.json());
  if (!sealed) {
    proofForm.hidden = true;
    say(window.location.hash.length < 2 ? "This link is missing its secret ending. Use the whole link, including the part after #." : "Something went wrong. Try again.");
    return;
  }

  renderProof(sealed);
  const seen = sessionStorage.getItem(arrivalKey(token)) === "1";
  if (!seen) {
    proofRoot.hidden = true;
    await playArrival();
    // Play the raven once per tab, then remember that this link has arrived.
    sessionStorage.setItem(arrivalKey(token), "1");
    proofRoot.hidden = false;
  }

  proofForm.hidden = false;
  say(sealed.blocks.length === 0 ? "There is nothing here to comment on." : "Sealed. You can add a comment.");
}

/**
 * Seals a comment on the whole chosen block with the proof key and posts it, then reloads the
 * proof. A delete may be empty; any other comment needs text.
 *
 * `token` is the proof token. Returns nothing. Seals a comment on the whole chosen block with
 * the proof key, posts it, and reloads the proof. A delete may be empty; any other comment
 * needs text.
 */
async function leaveMark(token: string): Promise<void> {
  const block = proofBlocks.find((item) => item.id === markBlock.value);
  if (!block) {
    fail("There is nothing here to comment on.");
    return;
  }

  const kind = markKind.value;
  const body = markBody.value;
  if (kind !== "delete" && body.length === 0) {
    fail("Write the comment first.");
    return;
  }

  // A delete may be empty; any other comment needs text.

  const payload: Record<string, unknown> = {
    blockId: block.id,
    rangeStart: 0,
    rangeEnd: block.kind === "figure" ? 0 : block.text.length,
    kind,
    body,
  };
  if (markLabel.value.length > 0) {
    payload.label = markLabel.value;
  }

  const key = proofKey ?? linkKeyFromHash();
  if (!key || proofPlain.length === 0) {
    fail("This link is missing its secret ending. Use the whole link, including the part after #.");
    return;
  }

  if (!markFits(proofPlain, {
    blockId: block.id,
    rangeStart: 0,
    rangeEnd: block.kind === "figure" ? 0 : block.text.length,
  })) {
    fail("That comment does not fit on this scroll.");
    return;
  }

  const envelope = await encryptWithKey(JSON.stringify(payload), key);
  const response = await fetch("/p/" + encodeURIComponent(token) + "/marks", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Quoin-Request": "1",
    },
    credentials: "same-origin",
    body: JSON.stringify({ envelope }),
  });
  if (response.status === 404) {
    proofRoot.replaceChildren();
    proofForm.hidden = true;
    say("This link is off, or it has expired.");
    return;
  }

  if (response.status === 429) {
    fail("Too many comments just now. Wait a moment.");
    return;
  }

  if (!response.ok) {
    fail("That comment does not fit on this scroll.");
    return;
  }

  markBody.value = "";
  await openProof(token);
  say("Comment added.");
}

/**
 * Saves the open scroll, seals it, stores the proof link, and asks for a name. The writing
 * surface closes while the wax is set.
 *
 * Takes no parameters. Returns nothing. Saves the open scroll, seals it, stores the proof link,
 * and asks for a name. The writing surface closes while the wax is set.
 */
async function sealDraft(): Promise<void> {
  const id = draftIdFromHash();
  if (!id) {
    fail("Something went wrong. Try again.");
    return;
  }

  const saved = await save();
  if (!saved) {
    return;
  }

  const canonical = currentCanonical();
  const keys = identityKeys ?? await ensureIdentity();
  if (!keys) {
    return;
  }

  if (!canonical) {
    fail("This scroll could not be sealed.");
    return;
  }

  const sealed = await sealPlaintext(canonical, { publicId: keys.publicId, publicKey: keys.encPublicKey });
  lastSeal = { hash: sealed.contentHash, envelope: JSON.stringify(sealed.envelope) };
  const response = await fetch("/drafts/" + id + "/seal", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Quoin-Request": "1",
    },
    credentials: "same-origin",
    body: JSON.stringify({
      contentHash: sealed.contentHash,
      pageCount: selectedPageCount(),
      thicknessMm,
      envelope: sealed.envelope,
      linkWrap: sealed.linkWrap,
    }),
  });
  if (response.status === 429) {
    fail("Too many seals just now. Wait a moment.");
    return;
  }

  if (!response.ok) {
    fail("This scroll could not be sealed.");
    return;
  }

  const payload: unknown = await response.json();
  if (!isRecord(payload) || typeof payload.token !== "string" || typeof payload.proofId !== "string") {
    fail("Something went wrong. Try again.");
    return;
  }

  proofLink.value = window.location.origin + "/p/" + payload.token + "#" + encodeBase64Url(sealed.linkKey);
  proofLink.hidden = true;
  tableSealed = true;
  sealStep = "name";
  // The link key stays in the fragment, which the browser does not send to the server.
  scrollName.value = titleInput.value.trim();
  hideWriting();
  syncBar();
  await playSeal();
  syncBar();
  scrollName.focus();
  say("Give this scroll a name.");
}

/**
 * Limits a number to an inclusive range so a drag cannot tilt the book past its stops.
 *
 * `value` is the number, and `min` and `max` are the inclusive stops. Returns the limited
 * number so a drag cannot tilt the book past its stops. Does not change the page.
 */
function clampTo(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Writes the book's pan and tilt onto the volume. The move eases only when the pose is
 * settling and motion is allowed.
 *
 * `settle` is whether the pose is coming to rest. Returns nothing. Writes the book's pan and
 * tilt onto the volume. The move eases only when settling and motion is allowed.
 */
function applyPose(settle: boolean): void {
  volumeTurn.classList.toggle("is-settling", settle && !prefersReducedMotion());
  volumeTurn.style.setProperty("--book-x", pose.x.toFixed(1) + "px");
  volumeTurn.style.setProperty("--book-y", pose.y.toFixed(1) + "px");
  volumeTurn.style.setProperty("--book-rx", pose.rx.toFixed(2) + "deg");
  volumeTurn.style.setProperty("--book-ry", pose.ry.toFixed(2) + "deg");
}

/**
 * Nudges the book back inside the window, with a small margin, when a drag would leave it off
 * the edge.
 *
 * Takes no parameters. Returns nothing. Nudges the book back inside the window, with a small
 * margin, when a drag would leave it off the edge.
 */
function keepOnScreen(): void {
  const rect = volumeFrame.getBoundingClientRect();
  const pad = 20;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let dx = 0;
  let dy = 0;
  if (rect.width <= vw - pad * 2) {
    // A book that fits is nudged fully inside; a larger book is kept from leaving both edges.
    if (rect.left < pad) {
      dx = pad - rect.left;
    } else if (rect.right > vw - pad) {
      dx = vw - pad - rect.right;
    }
  } else if (rect.left > pad) {
    dx = pad - rect.left;
  } else if (rect.right < vw - pad) {
    dx = vw - pad - rect.right;
  }

  if (rect.height <= vh - pad * 2) {
    if (rect.top < pad) {
      dy = pad - rect.top;
    } else if (rect.bottom > vh - pad) {
      dy = vh - pad - rect.bottom;
    }
  } else if (rect.top > pad) {
    dy = pad - rect.top;
  } else if (rect.bottom < vh - pad) {
    dy = vh - pad - rect.bottom;
  }

  if (dx !== 0 || dy !== 0) {
    pose.x += dx;
    pose.y += dy;
    applyPose(false);
  }
}

/**
 * Clears pan and tilt so the book sits flat on the desk.
 *
 * Takes no parameters. Returns nothing. Clears pan and tilt so the book sits flat on the desk.
 */
function restPose(): void {
  pose.x = 0;
  pose.y = 0;
  pose.rx = 0;
  pose.ry = 0;
  applyPose(false);
}

/**
 * Selects the visible desk surface and hides the sheet, press, reader, grid, and proof that
 * are not part of that view.
 *
 * `next` is the desk surface to show. Returns nothing. Hides the sheet, press, reader, grid,
 * and proof that are not part of that view.
 */
function setView(next: DeskView): void {
  view = next;
  openBook.hidden = next !== "book";
  hall.setWriting(next === "book");
  closedBook.hidden = next !== "closed";
  sheet.hidden = true;
  press.hidden = true;
  reader.hidden = true;
  // The hall draws the open scroll; the old sheet, press, and reader stay off.
  sheet.classList.remove("is-reader", "is-proof");
  proofRoot.hidden = next !== "proof";
  hidePicaGrid();
  sheetToggle.setAttribute("aria-pressed", "false");
}

/**
 * Returns a blank eight-page book with the default thickness and the typed face.
 *
 * Takes no parameters. Returns a blank eight-page book with the default thickness and the typed
 * face. Does not change the page.
 */
function emptyBook(): Book {
  return {
    version: 1,
    title: "",
    runningHead: "",
    pageCount: 8,
    thicknessMm: 0.1,
    face: "typed",
    blocks: [],
  };
}

/**
 * Removes the spine buttons before the shelf is painted again.
 *
 * Takes no parameters. Returns nothing. Removes the spine buttons before the shelf is painted
 * again.
 */
function clearShelves(): void {
  for (const row of shelfRows) {
    row.replaceChildren();
  }
}

/**
 * Adds a spine button for one draft. A locked draft is marked sealed and says this browser
 * does not have its key.
 *
 * `row` is one draft and `index` is its place on the shelf. Returns the spine button. A locked
 * draft is marked sealed and says this browser does not have its key. Places the button on a
 * shelf row.
 */
function addSpine(row: ListedDraft, index: number): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "shelf-scroll cloth-" + String(index % 6);
  const title = row.locked ? "Sealed" : row.title.length > 0 ? row.title : "Untitled";
  const shown = title.length > 32 ? title.slice(0, 32) : title;
  button.dataset.id = row.id;
  if (row.locked) {
    button.dataset.note = elsewhere;
    button.title = elsewhere;
    button.classList.add("is-sealed");
  }

  button.setAttribute("aria-label", title);
  const span = document.createElement("span");
  span.className = "spine-title";
  span.setAttribute("aria-hidden", "true");
  span.textContent = shown;
  button.append(span);
  button.addEventListener("pointerenter", () => {
    burst("rustle");
  });
  button.addEventListener("click", () => {
    takeFromShelf(row.id).catch(() => {
      fail("Something went wrong. Try again.");
    });
  });
  const shelfIndex = Math.min(shelfRows.length - 1, Math.floor(index / 6));
  shelfRows[shelfIndex].append(button);
  // Six spines fill a row; later scrolls go on the next shelf.
  return button;
}

/**
 * Copies the painted spines into the hall so the room's shelves match the buttons.
 *
 * Takes no parameters. Returns nothing. Copies the painted spines into the hall so the room's
 * shelves match the buttons.
 */
function publishShelves(): void {
  const rows: { id: string; title: string; note?: string }[] = [];
  for (const row of shelfRows) {
    const buttons = row.querySelectorAll<HTMLButtonElement>(".shelf-scroll");
    for (let index = 0; index < buttons.length; index += 1) {
      const button = buttons.item(index);
      if (!button) {
        continue;
      }

      const id = button.dataset.id ?? "";
      if (!id) {
        continue;
      }

      // A spine without an id cannot be opened from the hall.

      rows.push({
        id,
        title: button.getAttribute("aria-label") ?? "",
        note: button.dataset.note ?? "",
      });
    }
  }

  hall.setScrolls(rows);
}

/**
 * Rebuilds the visible spines from the draft list and publishes them to the hall.
 *
 * `rows` are the drafts. Returns nothing. Rebuilds the visible spines and publishes them to the
 * hall.
 */
function paintShelves(rows: ListedDraft[]): void {
  clearShelves();
  const open = visibleDrafts(rows);
  // Drafts that are away with a friend stay off this shelf.
  for (let index = 0; index < open.length; index += 1) {
    addSpine(open[index], index);
  }

  publishShelves();
}

/**
 * Hides the unused flight stand-in and asks the hall to carry that scroll to the table.
 *
 * `id` is the draft id. Returns the hall carry. Hides the unused flight stand-in and asks the
 * hall to carry that scroll to the table.
 */
function playTake(id: string): Promise<void> {
  flight.hidden = true;
  flightTitle.textContent = "";
  flightBook.className = "flight-book";
  return hall.carry(id);
}

/**
 * Hides the open book and asks the hall to go back to browsing the shelves.
 *
 * Takes no parameters. Returns the hall browse. Hides the open book and asks the hall to go
 * back to browsing the shelves.
 */
function playReturn(): Promise<void> {
  openBook.classList.remove("is-shutting");
  openBook.hidden = true;
  drafts.hidden = false;
  return hall.browse();
}

/**
 * Puts the title on the closed cover, plays the stamp, and runs the hall's roll and seal.
 *
 * Takes no parameters. Returns nothing. Puts the title on the closed cover, plays the stamp,
 * and runs the hall's roll and seal.
 */
async function playSeal(): Promise<void> {
  const title = titleInput.value.trim();
  closedTitle.textContent = title.length > 0 ? title : "Untitled";
  // The hall draws the wax; the old stamp and wax images stay hidden.
  wax.hidden = true;
  stamp.hidden = true;
  burst("stamp");
  await hall.rollAndSeal();
}

/**
 * Cancels any fold and hides the press so another view can take the desk.
 *
 * Takes no parameters. Returns nothing. Cancels any fold and hides the press so another view
 * can take the desk.
 */
function resetFold(): void {
  cancelAnimation();
  foldProgress = 0;
  // Drop the held fold so the next view does not inherit a half-open sheet.
  readerVisible = false;
  held = null;
  readerPage = 1;
  press.classList.remove("is-folding", "is-instant");
  sheet.classList.remove("is-folding");
  press.style.removeProperty("--fold");
  reader.hidden = true;
  press.hidden = true;
  updateFoldButton();
}

type ListedDraft = {
  id: string;
  title: string;
  locked: boolean;
};

/**
 * Decodes a base64url string, restoring padding, into bytes for WebAuthn challenges and
 * credential ids.
 *
 * `value` is a base64url string. Returns the decoded bytes, with padding restored, for WebAuthn
 * challenges and credential ids. Does not change the page.
 */
function bytesFromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  // WebAuthn strings drop padding; atob needs it restored.
  const binary = atob(padded + pad);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

/**
 * Encodes bytes as base64url without padding, for credential JSON sent to the server.
 *
 * `buffer` is the bytes. Returns base64url without padding, for credential JSON sent to the
 * server. Does not change the page.
 */
function base64Url(buffer: BufferSource): string {
  const bytes = ArrayBuffer.isView(buffer)
    ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
    : new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  // Credential JSON uses base64url without padding.
}

/**
 * Copies the authenticator-selection fields the browser accepts. A value that is not an object
 * is ignored.
 *
 * `value` is the server's authenticator-selection object. Returns the fields the browser
 * accepts, or null when the value is not an object. Does not change the page.
 */
function selectionOf(value: unknown): AuthenticatorSelectionCriteria | null {
  if (!isRecord(value)) {
    return null;
  }

  const selection: AuthenticatorSelectionCriteria = {};
  if (value.authenticatorAttachment === "platform" || value.authenticatorAttachment === "cross-platform") {
    selection.authenticatorAttachment = value.authenticatorAttachment;
  }

  // Unknown authenticator fields are left out so the browser does not reject the options.

  if (value.residentKey === "discouraged" || value.residentKey === "preferred" || value.residentKey === "required") {
    selection.residentKey = value.residentKey;
  }

  if (
    value.userVerification === "discouraged"
    || value.userVerification === "preferred"
    || value.userVerification === "required"
  ) {
    selection.userVerification = value.userVerification;
  }

  if (typeof value.requireResidentKey === "boolean") {
    selection.requireResidentKey = value.requireResidentKey;
  }

  return selection;
}

/**
 * Turns the server's registration payload into WebAuthn creation options. A missing or
 * mistyped field rejects the whole payload.
 *
 * `body` is the server's registration payload. Returns WebAuthn creation options, or null when
 * a field is missing or mistyped. Does not start the ceremony.
 */
function creationOptions(body: unknown): PublicKeyCredentialCreationOptions | null {
  if (!isRecord(body) || !isRecord(body.rp) || !isRecord(body.user) || typeof body.challenge !== "string") {
    return null;
  }

  // A missing or mistyped field rejects the whole payload rather than guessing.

  if (typeof body.rp.name !== "string" || typeof body.user.id !== "string") {
    return null;
  }

  if (typeof body.user.name !== "string" || typeof body.user.displayName !== "string") {
    return null;
  }

  if (!Array.isArray(body.pubKeyCredParams)) {
    return null;
  }

  const params: PublicKeyCredentialParameters[] = [];
  for (const item of body.pubKeyCredParams) {
    if (!isRecord(item) || item.type !== "public-key" || typeof item.alg !== "number") {
      return null;
    }

    params.push({ type: "public-key", alg: item.alg });
  }

  const options: PublicKeyCredentialCreationOptions = {
    challenge: bytesFromBase64Url(body.challenge),
    rp: {
      name: body.rp.name,
      id: typeof body.rp.id === "string" ? body.rp.id : undefined,
    },
    user: {
      id: bytesFromBase64Url(body.user.id),
      name: body.user.name,
      displayName: body.user.displayName,
    },
    pubKeyCredParams: params,
  };
  if (typeof body.timeout === "number") {
    options.timeout = body.timeout;
  }

  if (body.attestation === "none" || body.attestation === "indirect" || body.attestation === "direct") {
    options.attestation = body.attestation;
  }

  const selection = selectionOf(body.authenticatorSelection);
  if (selection) {
    options.authenticatorSelection = selection;
  }

  if (Array.isArray(body.excludeCredentials)) {
    // Excluded credentials are optional; a bad one still rejects the payload.
    const excluded: PublicKeyCredentialDescriptor[] = [];
    for (const item of body.excludeCredentials) {
      if (!isRecord(item) || item.type !== "public-key" || typeof item.id !== "string") {
        return null;
      }

      excluded.push({ type: "public-key", id: bytesFromBase64Url(item.id) });
    }

    options.excludeCredentials = excluded;
  }

  return options;
}

/**
 * Turns the server's sign-in payload into WebAuthn request options. A bad challenge or allowed
 * credential rejects the payload.
 *
 * `body` is the server's sign-in payload. Returns WebAuthn request options, or null when the
 * challenge or an allowed credential is bad. Does not start the ceremony.
 */
function assertionOptions(body: unknown): PublicKeyCredentialRequestOptions | null {
  if (!isRecord(body) || typeof body.challenge !== "string") {
    return null;
  }

  const options: PublicKeyCredentialRequestOptions = {
    challenge: bytesFromBase64Url(body.challenge),
  };
  if (typeof body.timeout === "number") {
    options.timeout = body.timeout;
  }

  if (typeof body.rpId === "string") {
    options.rpId = body.rpId;
  }

  if (
    body.userVerification === "discouraged"
    || body.userVerification === "preferred"
    || body.userVerification === "required"
  ) {
    options.userVerification = body.userVerification;
  }

  if (!Array.isArray(body.allowCredentials)) {
    return options;
  }

  // An omitted allow-list lets the authenticator pick a resident key.

  const allowed: PublicKeyCredentialDescriptor[] = [];
  for (const item of body.allowCredentials) {
    if (!isRecord(item) || item.type !== "public-key" || typeof item.id !== "string") {
      return null;
    }

    allowed.push({ type: "public-key", id: bytesFromBase64Url(item.id) });
  }

  options.allowCredentials = allowed;
  return options;
}

/**
 * Keeps only the authenticator transport names WebAuthn defines, so an unexpected string is
 * not sent back.
 *
 * `values` are transport names from the authenticator. Returns only the names WebAuthn defines,
 * so an unexpected string is not sent back. Does not change the page.
 */
function knownTransports(values: string[]): AuthenticatorTransport[] {
  const names = new Set(["ble", "hybrid", "internal", "nfc", "usb"]);
  const transports: AuthenticatorTransport[] = [];
  for (const value of values) {
    if (names.has(value)) {
      transports.push(value as AuthenticatorTransport);
    }
    // An unexpected transport name is dropped rather than sent back.
  }

  return transports;
}

/**
 * Serializes a new passkey attestation, including its transports, as the JSON the credentials
 * endpoint expects.
 *
 * `credential` is the new passkey. Returns the JSON the credentials endpoint expects, including
 * transports. Throws when the response is not an attestation. Does not send it.
 */
function attestationBody(credential: PublicKeyCredential): string {
  const response = credential.response;
  if (!(response instanceof AuthenticatorAttestationResponse)) {
    throw new Error("Not an attestation.");
  }

  const transports = typeof response.getTransports === "function"
    ? knownTransports(response.getTransports())
    : [];
  // Older authenticators do not report transports.
  return JSON.stringify({
    id: credential.id,
    rawId: base64Url(credential.rawId),
    type: credential.type,
    clientExtensionResults: encodeExtensions(credential.getClientExtensionResults()),
    response: {
      attestationObject: base64Url(response.attestationObject),
      clientDataJSON: base64Url(response.clientDataJSON),
      transports,
    },
  });
}

/**
 * Serializes a passkey assertion, and includes the user handle when the authenticator sent
 * one.
 *
 * `credential` is the signed-in passkey. Returns the JSON for the sessions endpoint, including
 * the user handle when the authenticator sent one. Throws when the response is not an
 * assertion. Does not send it.
 */
function assertionBody(credential: PublicKeyCredential): string {
  const response = credential.response;
  if (!(response instanceof AuthenticatorAssertionResponse)) {
    throw new Error("Not an assertion.");
  }

  const payload: Record<string, unknown> = {
    authenticatorData: base64Url(response.authenticatorData),
    clientDataJSON: base64Url(response.clientDataJSON),
    signature: base64Url(response.signature),
  };
  if (response.userHandle && response.userHandle.byteLength > 0) {
    payload.userHandle = base64Url(response.userHandle);
  }

  // The user handle is sent only when the authenticator included one.

  return JSON.stringify({
    id: credential.id,
    rawId: base64Url(credential.rawId),
    type: credential.type,
    clientExtensionResults: encodeExtensions(credential.getClientExtensionResults()),
    response: payload,
  });
}

/**
 * Turns a drafts response into shelf rows, decrypting each title when the key is here. One row
 * without a valid id rejects the list.
 *
 * `body` is a drafts response. Returns shelf rows, decrypting each title when the key is here,
 * or null when one row has no valid id. Does not paint the shelf.
 */
async function listedDrafts(body: unknown): Promise<ListedDraft[] | null> {
  if (!isRecord(body) || !Array.isArray(body.drafts)) {
    return null;
  }

  const keys = identityKeys;
  const rows: ListedDraft[] = [];
  for (const item of body.drafts) {
    if (!isRecord(item) || typeof item.id !== "string") {
      return null;
    }

    if (!/^[0-9a-f]{32}$/.test(item.id)) {
      return null;
    }

    // One bad id rejects the whole list so the shelf is not painted from a partial reply.

    const named = await titleOf(item.envelope, keys);
    rows.push({ id: item.id, title: named.title, locked: named.locked });
  }

  return rows;
}

/**
 * Reads a draft title. An envelope that cannot be opened with the current key is shown as
 * sealed.
 *
 * `envelope` is the stored draft and `keys` is this browser's key, or null. Returns the title
 * and whether the scroll is sealed. An envelope that cannot be opened is shown as sealed. Does
 * not change the page.
 */
async function titleOf(envelope: unknown, keys: IdentityKeys | null): Promise<{ title: string; locked: boolean }> {
  const sealed = readEnvelope(envelope);
  if (sealed && keys) {
    try {
      const book = bookFromDocument(JSON.parse(await decryptEnvelope(sealed, keys)));
      // A title that cannot be opened is shown as sealed, not as a blank spine.
      return book ? { title: book.title, locked: false } : { title: "Sealed", locked: true };
    } catch {
      return { title: "Sealed", locked: true };
    }
  }

  if (isRecord(envelope) && typeof envelope.title === "string" && Array.isArray(envelope.blocks)) {
    return { title: envelope.title, locked: false };
  }

  if (sealed) {
    return { title: "Sealed", locked: true };
  }

  return { title: "Sealed", locked: true };
}

/**
 * Returns to the closed gate, with the choices to create a library or sign in, and clears any
 * entrance that was waiting.
 *
 * Takes no parameters. Returns nothing. Returns to the closed gate, with the choices to create
 * a library or sign in, and clears any entrance that was waiting.
 */
function showSignedOut(): void {
  editor.hidden = true;
  drafts.hidden = true;
  volume.hidden = true;
  openBook.hidden = true;
  closedBook.hidden = true;
  proofRoot.hidden = true;
  gate.hidden = false;
  gateChoices.hidden = false;
  signInPanel.hidden = true;
  signInButton.hidden = false;
  newDeskButton.hidden = false;
  signInMore.hidden = true;
  enterHall.hidden = true;
  signOutButton.hidden = true;
  wax.hidden = true;
  hideSend();
  closePopups();
  pendingGateEnter = null;
  phraseRequired = false;
  if (!new URLSearchParams(window.location.search).get("drafts")) {
    hall.setScrolls([]);
  }
  // The drafts query keeps a painted shelf for a shot; otherwise the hall is cleared.
  if (!new URLSearchParams(window.location.search).get("shot")) {
    void hall.goGate(false);
  }
  syncBar();
  say("");
}

type GateEnter = { kind: "shelf"; rows: ListedDraft[]; message: string };

let pendingGateEnter: GateEnter | null = null;

// True while the twelve words are required before the front door may open.
let phraseRequired = false;

/**
 * Keeps the front door closed and shows the twelve-word form, with Sign out.
 * The passkey signed in, but this browser does not have the key yet, so a click
 * on the door does not enter the hall.
 *
 * `message` is the status line. Returns nothing. Keeps the front door closed and shows the
 * twelve-word form, with Sign out. A click on the door does not enter the hall.
 */
function showMissingKeyGate(message: string): void {
  phraseRequired = true;
  editor.hidden = true;
  drafts.hidden = true;
  volume.hidden = true;
  openBook.hidden = true;
  closedBook.hidden = true;
  proofRoot.hidden = true;
  gate.hidden = false;
  gateChoices.hidden = true;
  signInPanel.hidden = false;
  signInMore.hidden = false;
  enterHall.hidden = true;
  signOutButton.hidden = false;
  wax.hidden = true;
  hideSend();
  closePopups();
  pendingGateEnter = null;
  hall.setGateOpen(false);
  if (!new URLSearchParams(window.location.search).get("shot")) {
    void hall.goGate(false);
  }

  syncBar();
  say(message);
  restorePhrase.focus();
  // The door stays shut until the twelve words restore the key.
}

/**
 * Waits at the open door with a message, and remembers whether the next step is a new library
 * or a shelf already loaded.
 *
 * `next` is whether the following step is a new library or a loaded shelf, and `message` is the
 * status line. Returns nothing. Waits at the open door.
 */
function showAtGateSignedIn(next: GateEnter, message: string): void {
  phraseRequired = false;
  editor.hidden = true;
  drafts.hidden = true;
  volume.hidden = true;
  openBook.hidden = true;
  closedBook.hidden = true;
  proofRoot.hidden = true;
  gate.hidden = true;
  enterHall.hidden = false;
  signOutButton.hidden = true;
  wax.hidden = true;
  hideSend();
  closePopups();
  pendingGateEnter = next;
  if (!new URLSearchParams(window.location.search).get("shot")) {
    void hall.goGate(true);
  }
  // Remember the shelf so Enter can show it without fetching again.
  syncBar();
  say(message);
}

/**
 * Steps through the door into the hall. A shelf that was already loaded is shown as it was;
 * otherwise the shelf is fetched. A new library has no starter scroll.
 *
 * Takes no parameters. Returns nothing. Steps through the door into the hall. A shelf that was
 * already loaded is shown as it was; otherwise the shelf is fetched. A new library has no
 * starter scroll. The twelve words still required keep the door shut.
 */
async function enterFromGate(): Promise<void> {
  // The twelve words are still required, so the door does not open.
  if (phraseRequired) {
    enterHall.hidden = true;
    pendingGateEnter = null;
    hall.setGateOpen(false);
    return;
  }

  const pending = pendingGateEnter;
  pendingGateEnter = null;
  enterHall.hidden = true;
  gate.hidden = true;
  hall.setGateOpen(false);
  document.body.dataset.signed = "1";
  if (!pending) {
    await hall.goStart();
    await loadBookList();
    // Nothing was waiting, so the shelf is fetched after the walk in.
    say("");
    syncBar();
    return;
  }

  await hall.goStart();
  showBookList(pending.rows, pending.message);
}

/**
 * Shows the working desk and clears seal, send, and proof chrome. When the hash names a draft,
 * the hall presents that scroll.
 *
 * Takes no parameters. Returns nothing. Shows the working desk and clears seal, send, and proof
 * chrome. When the hash names a draft, the hall presents that scroll.
 */
function showWorkingDesk(): void {
  gate.hidden = true;
  enterHall.hidden = true;
  drafts.hidden = false;
  drafts.classList.remove("is-away");
  editor.hidden = false;
  volume.hidden = false;
  volume.classList.remove("is-returning");
  openBook.classList.remove("is-shutting");
  closedBook.classList.remove("is-carried");
  stage.classList.remove("is-to-window");
  proofLink.hidden = true;
  hideSend();
  proofRoot.hidden = true;
  proofForm.hidden = true;
  restPose();
  setView("book");
  wax.hidden = true;
  stamp.hidden = true;
  const openId = draftIdFromHash();
  if (openId) {
    hall.presentDraft(openId);
  }

  // The hash names the scroll the hall should lay on the table.

  syncBar();
  growParagraph();
}

/**
 * Hides the editor, the open book, and the proof, shows the shelves, and asks the hall to
 * browse.
 *
 * `message` is the status line. Returns nothing. Hides the editor, the open book, and the
 * proof, shows the shelves, and asks the hall to browse.
 */
function revealBookList(message: string): void {
  wax.hidden = true;
  stamp.hidden = true;
  editor.hidden = true;
  gate.hidden = true;
  enterHall.hidden = true;
  volume.hidden = false;
  volume.classList.remove("is-returning");
  openBook.classList.remove("is-shutting");
  openBook.hidden = true;
  closedBook.hidden = true;
  closedBook.classList.remove("is-carried");
  stage.classList.remove("is-to-window");
  drafts.classList.remove("is-away", "is-instant");
  drafts.hidden = false;
  proofLink.hidden = true;
  hideSend();
  proofRoot.hidden = true;
  proofForm.hidden = true;
  resetFold();
  void hall.browse();
  say(message);
  // Browsing puts the reader back among the shelves.
}

/**
 * Paints the given drafts and reveals the shelf with the status message.
 *
 * `rows` are the drafts and `message` is the status line. Returns nothing. Paints the drafts
 * and reveals the shelf.
 */
function showBookList(rows: ListedDraft[], message: string): void {
  paintShelves(rows);
  revealBookList(message);
}

/**
 * Fetches this library's drafts onto the shelf. No session returns to the gate. A locked
 * scroll explains that its key is not in this browser.
 *
 * Takes no parameters. Returns nothing. Fetches this library's drafts onto the shelf. No
 * session returns to the gate. A locked scroll explains that its key is not in this browser.
 */
async function loadBookList(): Promise<void> {
  const response = await fetch("/drafts", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (response.status === 404) {
    showSignedOut();
    return;
  }

  if (!response.ok) {
    editor.hidden = true;
    gate.hidden = true;
    drafts.hidden = true;
    say("Something went wrong. Try again.");
    return;
  }

  await ensureIdentity();
  const rows = await listedDrafts(await response.json());
  if (!rows) {
    say("Something went wrong. Try again.");
    return;
  }

  const shelfMessage = rows.some((row) => row.locked)
    ? elsewhere
      : rows.length === 0
      ? "This library has no scroll."
      : "";
  // A locked scroll means the key is not in this browser.
  showBookList(rows, shelfMessage);
}

/**
 * Saves the open scroll, clears its hash, and returns to the shelf. A move already running is
 * ignored, and a failed save stays on the scroll.
 *
 * Takes no parameters. Returns nothing. Saves the open scroll, clears its hash, and returns to
 * the shelf. A move already running is ignored, and a failed save stays on the scroll.
 */
async function returnToDesk(): Promise<void> {
  if (moving) {
    return;
  }

  moving = true;
  try {
    const saved = await save();
    if (!saved) {
      return;
    }

    const response = await fetch("/drafts", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      fail("Something went wrong. Try again.");
      return;
    }

    await ensureIdentity();
    const rows = await listedDrafts(await response.json());
    if (!rows) {
      fail("Something went wrong. Try again.");
      return;
    }

    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    const message = rows.length === 0 ? "This library has no scroll." : "";
    // Clear the hash so a reload opens the shelf, not the scroll that was just stored.
    paintShelves(rows);
    if (!prefersReducedMotion()) {
      await playReturn();
    }

    revealBookList(message);
  } finally {
    moving = false;
  }
}

/**
 * Points the hash at a draft and installs that scroll's words on the shared page. False when
 * the scroll cannot be opened or a move started while it was being read. The hash stays put
 * until the words are installed.
 *
 * `id` is the draft id. Returns true when that scroll's words are on the shared page. False
 * when the scroll cannot be opened or a move started while it was being read. The hash stays
 * put until the words are installed.
 */
async function openListed(id: string): Promise<boolean> {
  const opened = await openDesk(id);
  if (!opened) {
    return false;
  }

  window.history.replaceState(null, "", window.location.pathname + window.location.search + "#" + id);
  return true;
  // The hash is written only after the words are on the page.
}

/**
 * Carries a shelf scroll to the table and opens it. The new words are painted before the sheet
 * is laid flat, so that is what the reader sees as the sheet comes down. The notice names that
 * scroll. A take already running is ignored, and a move that starts while the scroll is read
 * leaves the table as it was.
 *
 * `id` is the draft id. Returns nothing. Carries that scroll to the table and opens it. The new
 * words are painted before the sheet is laid flat. A take already running is ignored, and a
 * move that starts while the scroll is read leaves the table as it was.
 */
async function takeFromShelf(id: string): Promise<void> {
  if (moving) {
    return;
  }

  moving = true;
  try {
    const opened = await openListed(id);
    if (!opened) {
      return;
    }

    tableSealed = false;
    sealStep = "";
    await playTake(id);
    if (hall.openId() !== id) {
      return;
    }

    // A later move may have taken the table; do not open a scroll that is no longer there.
    showWorkingDesk();
    notice(openedScrollNotice(book.title));
  } finally {
    moving = false;
  }
}

/**
 * Registers a passkey for this library. If the authenticator rejects the PRF extension, it
 * tries once more without that extension.
 *
 * Takes no parameters. Returns nothing. Registers a passkey for this library. If the
 * authenticator rejects the PRF extension, it tries once more without that extension.
 */
async function attachPasskey(): Promise<void> {
  if (!window.PublicKeyCredential) {
    fail("This browser cannot use a passkey.");
    return;
  }

  let usePrf = true;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const optionsResponse = await fetch("/credentials/options", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "X-Quoin-Request": "1",
      },
      credentials: "same-origin",
    });
    if (!optionsResponse.ok) {
      fail(optionsResponse.status === 400 ? "That passkey was not accepted." : "Something went wrong. Try again.");
      return;
    }

    const createdOptions = creationOptions(await optionsResponse.json());
    if (!createdOptions) {
      fail("Something went wrong. Try again.");
      return;
    }

    let ceremony: Awaited<ReturnType<typeof callWithOptionalPrf>>;
    try {
      ceremony = await callWithOptionalPrf(
        createdOptions,
        usePrf,
        (publicKey) => navigator.credentials.create({ publicKey }),
      );
    } catch {
      fail("The passkey step was not finished.");
      return;
    }
    if (ceremony.cancelled || !(ceremony.credential instanceof PublicKeyCredential)) {
      fail("The passkey step was not finished.");
      return;
    }

    void refreshPrfBackup();
    const response = await fetch("/credentials", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Quoin-Request": "1",
      },
      credentials: "same-origin",
      body: attestationBody(ceremony.credential),
    });
    if (response.ok) {
      say("Passkey added.");
      return;
    }

    const code = await readError(response);
    console.error("Passkey registration was not accepted.", response.status, code);
    if (attempt === 0 && retrySignInWithoutPrf(ceremony.usedPrf, ceremony.prfSecret)) {
      usePrf = false;
      continue;
    }

    fail("That passkey was not accepted.");
    return;
    // One retry without PRF covers authenticators that reject that extension.
  }
}

/**
 * Signs in with a passkey. When this browser already has the key, it waits at the open door
 * with this library's shelf. When the key is missing, the door stays shut and the twelve words
 * are asked for. Too many tries, a cancelled prompt, or a credential the server no longer has
 * will stop the attempt.
 *
 * Takes no parameters. Returns true when the passkey signed in. When this browser already has
 * the key, it waits at the open door with this library's shelf. When the key is missing, the
 * door stays shut and the twelve words are asked for. Too many tries, a cancelled prompt, or a
 * credential the server no longer has stop the attempt.
 */
async function signIn(): Promise<boolean> {
  if (!window.PublicKeyCredential) {
    fail("This browser cannot use a passkey.");
    return false;
  }

  let usePrf = true;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const optionsResponse = await fetch("/sessions/options", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "X-Quoin-Request": "1",
      },
      credentials: "same-origin",
    });
    if (optionsResponse.status === 429) {
      fail("Too many sign-in tries. Wait a moment.");
      return false;
    }

    if (!optionsResponse.ok) {
      fail("Something went wrong. Try again.");
      return false;
    }

    const assertedOptions = assertionOptions(await optionsResponse.json());
    if (!assertedOptions) {
      fail("Something went wrong. Try again.");
      return false;
    }

    let ceremony: Awaited<ReturnType<typeof callWithOptionalPrf>>;
    try {
      ceremony = await callWithOptionalPrf(
        assertedOptions,
        usePrf,
        (publicKey) => navigator.credentials.get({ publicKey }),
      );
    } catch {
      fail("The passkey step was not finished.");
      return false;
    }
    if (ceremony.cancelled || !(ceremony.credential instanceof PublicKeyCredential)) {
      fail("The passkey step was not finished.");
      return false;
    }

    void refreshPrfBackup();
    const response = await fetch("/sessions", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Quoin-Request": "1",
      },
      credentials: "same-origin",
      body: assertionBody(ceremony.credential),
    });
    if (response.status === 429) {
      fail("Too many sign-in tries. Wait a moment.");
      return false;
    }

    if (!response.ok) {
      const code = await readError(response);
      console.error("Passkey sign-in was not accepted.", response.status, code);
      if (code === "unknown_credential") {
        fail("This passkey belongs to a library this server no longer has. Use your recovery phrase or start a new library.");
        return false;
      }

      // A credential the server no longer has cannot be retried as a PRF failure.

      if (attempt === 0 && retrySignInWithoutPrf(ceremony.usedPrf, ceremony.prfSecret)) {
        usePrf = false;
        continue;
      }

      fail("That passkey was not accepted.");
      return false;
    }

    identityKeys = null;
    await ensureIdentity();
    const rows = await listedDrafts(await response.json());
    if (!rows) {
      fail("Something went wrong. Try again.");
      return false;
    }

    if (!identityKeys || rows.some((row) => row.locked)) {
      showMissingKeyGate(signedInElsewhere);
      return true;
    }

    // Sign-in succeeded, but the scrolls stay locked until this browser has the key.

    const shelfMessage = rows.length === 0 ? "This library has no scroll." : "";
    showAtGateSignedIn({ kind: "shelf", rows, message: shelfMessage }, "Signed in.");
    return true;
  }

  return false;
}

/**
 * Reads an error code from a JSON body, or returns empty when the response is not that shape.
 *
 * `response` is the failed reply. Returns an error code from a JSON body, or empty when the
 * response is not that shape. Does not change the page.
 */
async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    return isRecord(body) && typeof body.error === "string" ? body.error : "";
  } catch {
    return "";
  }
}

/**
 * Creates an empty encrypted draft and returns its id. A missing key or a failed save returns
 * empty.
 *
 * Takes no parameters. Returns the new draft id, or empty when the key is missing or the save
 * failed. Creates an empty encrypted draft.
 */
async function postDraft(): Promise<string> {
  const keys = await ensureIdentity();
  if (!keys) {
    return "";
  }

  const envelope = await encryptFor(EMPTY_DOCUMENT, [{ publicId: keys.publicId, publicKey: keys.encPublicKey }]);
  const response = await fetch("/drafts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Quoin-Request": "1",
    },
    credentials: "same-origin",
    body: JSON.stringify(envelope),
  });
  if (!response.ok) {
    fail("The new scroll could not be saved.");
    return "";
  }

  return draftId(await response.json());
  // The empty document is encrypted before it is stored, so the server never sees the writing.
}

/**
 * Clears any cabin already open, then creates a new key, a passkey, and the twelve backup
 * words. The shelf stays empty until the traveler places a scroll, and the door waits.
 *
 * Takes no parameters. Returns nothing. Clears any cabin already open, then creates a new key,
 * a passkey, and the twelve backup words. The shelf stays empty until the traveler places a
 * scroll, and the door waits.
 */
async function createDesk(): Promise<void> {
  await forgetCabin();
  let keys: IdentityKeys;
  try {
    keys = await generateIdentity();
    await saveIdentity(keys);
  } catch {
    fail("This browser could not save a new library key.");
    return;
  }

  identityKeys = keys;
  const registered = await registerIdentity(keys, true);
  if (!registered) {
    identityKeys = null;
    editor.hidden = true;
    return;
  }

  try {
    await attachPasskey();
  } catch {
    fail("The passkey step was not finished.");
    return;
  }

  if (state.classList.contains("is-error")) {
    return;
  }

  await offerBackup();
  // The twelve words are shown only after the passkey step finished without an error.

  showAtGateSignedIn(
    { kind: "shelf", rows: [], message: "This library has no scroll." },
    "Your library is ready.",
  );
  beginCabinGuide(keys.publicId);
}

let guidePublicId = "";
let guideStep = 0;
let guideOpenedFriends = false;

/**
 * Shows the cabin tour at its first step.
 *
 * `publicId` is the new library. Returns nothing. Shows the cabin tour at its first step.
 */
function openCabinGuide(publicId: string): void {
  guidePublicId = publicId;
  guideStep = 0;
  paintCabinGuide();
  cabinGuide.hidden = false;
}

/**
 * Paints the current step. The last step says Done.
 *
 * Takes no parameters. Returns nothing. Paints the current step. The last step says Done.
 */
function paintCabinGuide(): void {
  const view = guideView(guideStep);
  guideStepText.textContent = view.title;
  // The last step's button says Done; earlier steps say Next.
  guideCount.textContent = view.count;
  guideBody.textContent = view.body;
  guideNext.textContent = view.nextLabel;
  showGuidePlace(view.place);
}

/**
 * Opens the friends list on that step, and walks the view to the place.
 *
 * `place` is the tour stop. Returns nothing. Opens the friends list on that step, and walks the
 * view to the place.
 */
function showGuidePlace(place: GuidePlace): void {
  if (place === "friends") {
    friendsPanel.hidden = false;
    friendsOpen.setAttribute("aria-expanded", "true");
    guideOpenedFriends = true;
  } else if (guideOpenedFriends) {
    friendsPanel.hidden = true;
    friendsOpen.setAttribute("aria-expanded", "false");
    guideOpenedFriends = false;
  }

  // Close the friends list when the tour leaves that step, if the tour opened it.

  void hall.showGuide(place);
}

/**
 * Shows the tour once for a new library and remembers it as done, so a later visit does not
 * show it again.
 *
 * `publicId` is the new library. Returns nothing. Shows the tour once and remembers it as done,
 * so a later visit does not show it again.
 */
function beginCabinGuide(publicId: string): void {
  markGuideDone(localStorage, publicId);
  openCabinGuide(publicId);
  // Remember the tour as done before it is shown, so a reload does not start it again.
}

/**
 * Closes the tour. Skip and Done both end here, and the library is already remembered as done.
 *
 * Takes no parameters. Returns nothing. Closes the tour. Skip and Done both end here, and the
 * library is already remembered as done.
 */
function finishCabinGuide(): void {
  if (guidePublicId) {
    markGuideDone(localStorage, guidePublicId);
  }

  // Skip and Done both close the friends list if the tour opened it.

  if (guideOpenedFriends) {
    friendsPanel.hidden = true;
    friendsOpen.setAttribute("aria-expanded", "false");
    guideOpenedFriends = false;
  }

  hall.cancelGuide();
  cabinGuide.hidden = true;
}

/**
 * Moves to the next step, or closes the tour on the last one.
 *
 * Takes no parameters. Returns nothing. Moves to the next step, or closes the tour on the last
 * one.
 */
function advanceCabinGuide(): void {
  if (guideView(guideStep).last) {
    finishCabinGuide();
    return;
  }

  guideStep += 1;
  paintCabinGuide();
}

/**
 * Creates an empty scroll, opens it for writing, and refreshes the shelf behind it.
 * Clears the empty-shelf line, because a scroll is on the table now.
 *
 * Takes no parameters. Returns nothing. Creates an empty scroll, opens it for writing, and
 * refreshes the shelf behind it. Clears the empty-shelf line, because a scroll is on the table
 * now.
 */
async function startFromOutline(): Promise<void> {
  if (moving) {
    return;
  }

  moving = true;
  try {
    const id = await postDraft();
    if (!id) {
      if (!state.classList.contains("is-error")) {
        fail("Something went wrong. Try again.");
      }
      return;
    }

    window.location.hash = id;
    applyBook(emptyBook());
    // Paint a blank book before the hall lays the new scroll on the table.
    gate.hidden = true;
    tableSealed = false;
    sealStep = "";
    hall.presentDraft(id);
    const response = await fetch("/drafts", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (response.ok) {
      const rows = await listedDrafts(await response.json());
      if (rows) {
        paintShelves(rows);
      }
    }

    syncBar();
    say("");
    focusWriting();
  } finally {
    moving = false;
  }
}

/**
 * Deletes the open draft, leaves the page if it is open, and repaints the shelf.
 *
 * Takes no parameters. Returns nothing. Deletes the open draft, leaves the page if it is open,
 * and repaints the shelf. A move already running is ignored.
 */
async function deleteOpenScroll(): Promise<void> {
  if (moving) {
    return;
  }

  const id = draftIdFromHash();
  if (!id) {
    fail("Something went wrong. Try again.");
    return;
  }

  moving = true;
  try {
    const response = await fetch("/drafts/" + id, {
      method: "DELETE",
      headers: {
        Accept: "application/json",
        "X-Quoin-Request": "1",
      },
      credentials: "same-origin",
    });
    if (!response.ok) {
      fail("That scroll could not be deleted.");
      return;
    }

    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    hall.removeOpen();
    tableSealed = false;
    sealStep = "";
    hideWriting();
    if (hall.view() === "page") {
      await hall.leavePage();
    }

    // Leave the open page before the shelf is painted again.
    const listed = await fetch("/drafts", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (listed.ok) {
      const rows = await listedDrafts(await listed.json());
      if (rows) {
        paintShelves(rows);
      }
    }

    syncBar();
    say("The scroll is gone.");
  } finally {
    moving = false;
  }
}

/**
 * Removes the session entries this desk owns. Storage that a private window refuses is
 * ignored.
 *
 * Takes no parameters. Returns nothing. Removes the session entries this desk owns. Storage
 * that a private window refuses is ignored.
 */
function clearSessionCache(): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index);
      if (key) {
        keys.push(key);
      }
    }

    for (const key of sessionKeysToClear(keys)) {
      sessionStorage.removeItem(key);
    }
  } catch {
    // A private window can refuse storage.
  }
}

/**
 * Drops the in-memory library, the stored key, the shelf, and the server session. The local
 * cabin is already clear if the sign-out request fails.
 *
 * Takes no parameters. Returns nothing. Drops the in-memory library, the stored key, the shelf,
 * and the server session. The local cabin is already clear if the sign-out request fails.
 */
async function forgetCabin(): Promise<void> {
  identityKeys = null;
  sessionBackup = null;
  sessionPhrase = "";
  pendingGateEnter = null;
  phraseRequired = false;
  heldScroll = null;
  heldLetter = null;
  arrivalId = "";
  tableSealed = false;
  sealStep = "";
  hall.setGateOpen(false);
  hall.removeOpen();
  clearShelves();
  hall.setScrolls([]);
  clearSessionCache();
  ravenArrival.hidden = true;
  try {
    await clearIdentity();
  } catch {
    // The next cabin still starts empty if this browser refuses the store.
  }

  try {
    await fetch("/sessions/sign-out", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "X-Quoin-Request": "1",
      },
    });
  } catch {
    // The local cabin is already cleared if the network drops.
  }

  if (window.location.hash.length > 1) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  // Drop the draft hash so the next visit does not try to open a scroll from the old cabin.
}

/**
 * Forgets this cabin and returns to the signed-out gate. The passkey stays on the device.
 *
 * Takes no parameters. Returns nothing. Forgets this cabin and returns to the signed-out gate.
 * The passkey stays on the device.
 */
async function dropSession(): Promise<void> {
  await forgetCabin();
  showSignedOut();
  say("Signed out. The passkey stays on this device.");
}

/**
 * Shows the door for a browser that already has a session. When the key is missing, the door
 * stays shut and the twelve words are asked for. Otherwise sign-out is available and the door
 * is open.
 *
 * Takes no parameters. Returns nothing. Shows the door for a browser that already has a
 * session. When the key is missing, the door stays shut and the twelve words are asked for.
 * Otherwise sign-out is available and the door is open.
 */
async function showSavedSession(): Promise<void> {
  await ensureIdentity();
  let locked = !identityKeys;
  if (identityKeys) {
    const listed = await fetch("/drafts", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (listed.ok) {
      const rows = await listedDrafts(await listed.json());
      locked = rows?.some((row) => row.locked) ?? false;
    }
  }

  if (locked) {
    showMissingKeyGate(signedInElsewhere);
    return;
  }

  // A saved session without the key keeps the door shut.

  editor.hidden = true;
  drafts.hidden = true;
  volume.hidden = true;
  openBook.hidden = true;
  closedBook.hidden = true;
  proofRoot.hidden = true;
  gate.hidden = false;
  gateChoices.hidden = false;
  signInPanel.hidden = true;
  signInMore.hidden = true;
  signOutButton.hidden = false;
  newDeskButton.hidden = false;
  openSignIn.hidden = false;
  enterHall.hidden = true;
  wax.hidden = true;
  hideSend();
  closePopups();
  pendingGateEnter = null;
  if (!new URLSearchParams(window.location.search).get("shot")) {
    void hall.goGate(true);
  }

  syncBar();
  say("");
}

/**
 * Loads and paints this library's shelf. A failed request clears the scrolls in the hall.
 *
 * Takes no parameters. Returns nothing. Loads and paints this library's shelf. A failed request
 * clears the scrolls in the hall.
 */
async function paintOwnedDrafts(): Promise<void> {
  const response = await fetch("/drafts", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    hall.setScrolls([]);
    return;
  }

  await ensureIdentity();
  const rows = await listedDrafts(await response.json());
  if (!rows) {
    return;
  }

  paintShelves(rows);
  // A failed list leaves the hall empty rather than showing a stale shelf.
}

/**
 * Checks for an existing desk session. No session shows the signed-out gate. The shot query
 * paints the shelf in place; any other saved session waits at the door.
 *
 * Takes no parameters. Returns nothing. Checks for an existing desk session. No session shows
 * the signed-out gate. The shot query paints the shelf in place; any other saved session waits
 * at the door.
 */
async function startDesk(): Promise<void> {
  const response = await fetch("/desk", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (response.status === 404) {
    showSignedOut();
    return;
  }

  if (!response.ok) {
    editor.hidden = true;
    gate.hidden = true;
    drafts.hidden = true;
    say("Something went wrong. Try again.");
    return;
  }

  if (new URLSearchParams(window.location.search).get("shot")) {
    signOutButton.hidden = false;
    await paintOwnedDrafts();
    return;
  }

  // The shot query paints the shelf in place instead of waiting at the door.

  await showSavedSession();
}

/**
 * Opens one draft, or the shelf when no id is given. A draft this browser cannot decrypt says
 * the key is elsewhere. A scripted move that starts while the draft is read leaves the page
 * alone. True when that draft's words are on the shared page.
 *
 * `id` is the draft id, and defaults to the hash. Returns true when that draft's words are on
 * the shared page. Opens one draft, or the shelf when no id is given. A draft this browser
 * cannot decrypt says the key is elsewhere. A scripted move that starts while the draft is read
 * leaves the page alone.
 */
async function openDesk(id = draftIdFromHash()): Promise<boolean> {
  if (!id) {
    await loadBookList();
    return false;
  }

  const loaded = await readShelfScroll(id);
  if (!loaded || hall.busy()) {
    return false;
  }

  // A scripted move that started while the draft was read leaves the page alone.

  applyBook(loaded);
  return true;
}

/**
 * Fetches one draft and reads its book. A missing scroll, a locked key, or a bad payload is
 * reported and returns null. Does not change the hash or the page.
 *
 * `id` is the draft id. Returns the book, or null when the scroll is missing, locked, or a bad
 * payload. Reports the failure. Does not change the hash or the page.
 */
async function readShelfScroll(id: string): Promise<Book | null> {
  const response = await fetch("/drafts/" + id, { credentials: "same-origin" });
  if (!response.ok) {
    editor.hidden = true;
    volume.hidden = true;
    say("That scroll is not on this shelf.");
    return null;
  }

  const loaded = await openStored(await response.json());
  if (loaded === "locked") {
    say(signedInElsewhere);
    return null;
  }

  // The hash and the page stay as they were when this scroll cannot be read.

  if (!loaded) {
    editor.hidden = true;
    volume.hidden = true;
    say("Something went wrong. Try again.");
    return null;
  }

  return loaded;
}

editor.addEventListener("submit", (event) => {
  event.preventDefault();
});

pageCountInput.addEventListener("change", () => {
  readerPage = clampPage(readerPage, selectedPageCount());
  redraw();
});

thicknessInput.addEventListener("input", () => {
  thicknessMm = clampThickness(Number(thicknessInput.value));
  redraw();
});

sideButton.addEventListener("click", () => {
  side = side === "front" ? "back" : "front";
  if (held) {
    held = {
      page: held.page,
      press: { sheet: held.press.sheet, side },
    };
  }

  updateSideButton();
  if (!readerIsOpen()) {
    renderPress();
  }
});

sealButton.addEventListener("click", () => {
  sealDraft().catch(() => {
    fail("Something went wrong. Try again.");
  });
});

namePanel.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = scrollName.value.trim();
  titleInput.value = name.length > 0 ? name : "Untitled";
  hall.renameOpen(titleInput.value);
  save().then((ok) => {
    if (!ok) {
      return;
    }

    sealStep = "after";
    syncBar();
    notice("Move it to the shelf, or send it by raven.");
  }).catch(() => {
    fail("Something went wrong. Try again.");
  });
});

deliveryEdit.addEventListener("click", () => {
  if (!deliveryHold || deliveryHold.permission === "read") {
    return;
  }

  deliveryHold = { ...deliveryHold, edited: true };
  titleInput.readOnly = deliveryHold.permission === "append";
  paragraphInput.readOnly = false;
  syncBar();
  focusWriting();
});

deliveryDelete.addEventListener("click", () => {
  if (!deliveryHold) {
    return;
  }

  try {
    sessionStorage.setItem("quoin-dismiss:" + deliveryHold.letterId, "1");
  } catch {
    // This browser will show the arrival again.
  }

  deliveryHold = null;
  sealStep = "";
  hall.removeOpen();
  hideWriting();
  syncBar();
  notice("The scroll is gone.");
});

moveShelfButton.addEventListener("click", () => {
  resumeAudio();
  if (!hall.shelfHasRoom()) {
    sealStep = "after";
    tableSealed = true;
    syncBar();
    notice("The shelf is full.");
    return;
  }

  sealStep = "";
  tableSealed = true;
  syncBar();
  notice("Choose a cubby.");
  hall.shelveOpen().then((placed) => {
    tableSealed = hall.hasScroll();
    if (!placed) {
      sealStep = "after";
      tableSealed = true;
    }

    syncBar();
    if (placed) {
      notice("It is on the shelf.");
    }
  }).catch(() => {
    fail("Something went wrong. Try again.");
  });
});

sendRavenButton.addEventListener("click", () => {
  resumeAudio();
  sealStep = "send";
  syncBar();
  showSendStep();
});

sendAddButton.addEventListener("click", () => {
  rememberFriend(sendFriendId).catch(() => {
    say("The friend could not be added.");
  });
});

deleteButton.addEventListener("click", () => {
  deleteOpenScroll().catch(() => {
    fail("Something went wrong. Try again.");
  });
});

hallBack.addEventListener("click", () => {
  resumeAudio();
  if (hall.choosingShelf()) {
    hall.cancelShelve();
    return;
  }

  if (hall.view() === "page") {
    void hall.leavePage();
    return;
  }

  void hall.goStart();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") {
    return;
  }

  if (hall.view() === "page") {
    void hall.leavePage();
    return;
  }

  if (!gate.hidden && !signInPanel.hidden) {
    showGateChoices();
  }
});

signInButton.addEventListener("click", () => {
  signIn().catch(() => {
    fail("Something went wrong. Try again.");
  });
});

/**
 * Returns to New Traveler and Sign in, and closes the twelve words.
 *
 * Takes no parameters. Returns nothing. Returns to New Traveler and Sign in, and closes the
 * twelve words.
 */
function showGateChoices(): void {
  signInMore.hidden = true;
  signInPanel.hidden = true;
  gateChoices.hidden = false;
  openSignIn.focus();
}

openSignIn.addEventListener("click", () => {
  gateChoices.hidden = true;
  signInPanel.hidden = false;
  signInMore.hidden = true;
  signInButton.focus();
});

signInBack.addEventListener("click", () => {
  showGateChoices();
});

recoverCabin.addEventListener("click", () => {
  signInMore.hidden = !signInMore.hidden;
});

enterHall.addEventListener("click", () => {
  enterFromGate().catch(() => {
    fail("Something went wrong. Try again.");
  });
});

newDeskButton.addEventListener("click", () => {
  createDesk().catch(() => {
    fail("Something went wrong. Try again.");
  });
});

guideNext.addEventListener("click", () => {
  advanceCabinGuide();
});

guideSkip.addEventListener("click", () => {
  finishCabinGuide();
});

signOutButton.addEventListener("click", () => {
  dropSession().catch(() => {
    fail("Something went wrong. Try again.");
  });
});

newScrollButton.addEventListener("click", () => {
  startFromOutline().catch(() => {
    fail("Something went wrong. Try again.");
  });
});

deskButton.addEventListener("click", () => {
  returnToDesk().catch(() => {
    fail("Something went wrong. Try again.");
  });
});

/**
 * Applies the handwriting named on the button under the pointer. The face comes from
 * that button, so one click cannot step on to a different face.
 *
 * `event` is the click. Returns nothing. Applies the handwriting named on the button under the
 * pointer. The face comes from that button, so one click cannot step on to a different face.
 */
function chooseClickedFace(event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }

  const button = target.closest("button");
  const face = button?.dataset.face;
  if (face === "typed" || face === "elegant" || face === "medieval") {
    chooseFace(face);
  }
  // The face comes from the clicked button, so one click cannot step to another face.
}

faceChoices.addEventListener("click", chooseClickedFace);

proofForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const token = proofToken();
  if (!token) {
    return;
  }

  leaveMark(token).catch(() => {
    fail("Something went wrong. Try again.");
  });
});

/**
 * Closes the reader back to the book and restores the sheet and side the fold was holding.
 *
 * Takes no parameters. Returns nothing. Closes the reader back to the book and restores the
 * sheet and side the fold was holding.
 */
function closeReaderToBook(): void {
  cancelAnimation();
  if (held) {
    const place = unfoldPress(held);
    pressSheet = place.sheet;
    side = place.side;
    held = null;
  }

  foldProgress = 0;
  readerVisible = false;
  setFolding(false);
  press.style.removeProperty("--fold");
  updateSideButton();
  setView("book");
  // Restore the sheet and side the fold was holding before returning to the book.
  updateFoldButton();
}

/**
 * Opens the reader from the book without a fold animation, and remembers that this opening
 * started from the book so closing returns there.
 *
 * Takes no parameters. Returns nothing. Opens the reader from the book without a fold
 * animation, and remembers that this opening started from the book so closing returns there.
 */
function openReaderFromBook(): void {
  cancelAnimation();
  foldOrigin = "book";
  ensureHeld();
  readerVisible = true;
  // Remember that this opening started from the book, so closing returns there.
  foldProgress = 1;
  setFolding(false);
  setView("reader");
  renderReader();
  updateFoldButton();
}

foldButton.addEventListener("click", () => {
  if (ignoreFoldClick) {
    ignoreFoldClick = false;
    return;
  }

  if (readerIsOpen()) {
    if (foldOrigin === "sheet") {
      animateTo(0);
      return;
    }

    closeReaderToBook();
    return;
  }

  if (view === "sheet") {
    foldOrigin = "sheet";
    ensureHeld();
    animateTo(1);
    return;
  }

  openReaderFromBook();
});

sheetToggle.addEventListener("click", () => {
  cancelAnimation();
  if (held) {
    const place = unfoldPress(held);
    pressSheet = place.sheet;
    side = place.side;
    held = null;
  }

  foldProgress = 0;
  readerVisible = false;
  setFolding(false);
  press.style.removeProperty("--fold");
  updateSideButton();
  if (view === "sheet") {
    setView("book");
  } else {
    setView("sheet");
    renderPress();
  }

  updateFoldButton();
});

/**
 * Draws a 16-pixel grid over the sheet. It does nothing unless the sheet is the current view.
 *
 * Takes no parameters. Returns nothing. Draws a 16-pixel grid over the sheet. Does nothing
 * unless the sheet is the current view.
 */
function showPicaGrid(): void {
  if (view !== "sheet") {
    return;
  }

  const width = Math.max(1, Math.round(sheet.clientWidth));
  const height = Math.max(1, Math.round(sheet.clientHeight));
  picaGrid.setAttribute("viewBox", "0 0 " + String(width) + " " + String(height));
  picaGrid.replaceChildren();
  for (let x = 0; x <= width; x += 16) {
    // Sixteen pixels is one pica on this sheet.
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", String(x));
    line.setAttribute("y1", "0");
    line.setAttribute("x2", String(x));
    line.setAttribute("y2", String(height));
    line.setAttribute("stroke", "#C23B22");
    line.setAttribute("stroke-width", "1");
    picaGrid.append(line);
  }

  for (let y = 0; y <= height; y += 16) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", "0");
    line.setAttribute("y1", String(y));
    line.setAttribute("x2", String(width));
    line.setAttribute("y2", String(y));
    line.setAttribute("stroke", "#C23B22");
    line.setAttribute("stroke-width", "1");
    picaGrid.append(line);
  }

  sheet.classList.add("is-grid");
}

/**
 * Removes the measure grid from the sheet.
 *
 * Takes no parameters. Returns nothing. Removes the measure grid from the sheet.
 */
function hidePicaGrid(): void {
  sheet.classList.remove("is-grid");
  picaGrid.replaceChildren();
}

/**
 * Reports whether a key landed in a field or a menu, so shortcuts do not fire while the reader
 * is typing.
 *
 * `target` is the event target. Returns true when a key landed in a field or a menu, so
 * shortcuts do not fire while the reader is typing. Does not change the page.
 */
function typingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement;
  // Shortcuts must not fire while the reader is typing in a field or a menu.
}

document.addEventListener("keydown", (event) => {
  if ((event.key === "g" || event.key === "G")
    && !event.repeat
    && !event.altKey
    && !event.ctrlKey
    && !event.metaKey
    && !typingTarget(event.target)) {
    event.preventDefault();
    showPicaGrid();
  }

  if (!readerIsOpen()) {
    return;
  }

  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
    return;
  }

  if (event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }

  const target = event.target;
  if (
    target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement
  ) {
    return;
  }

  event.preventDefault();
  const count = selectedPageCount();
  turnReader(event.key === "ArrowRight" ? nextPage(readerPage, count) : previousPage(readerPage, count));
});

document.addEventListener("keyup", (event) => {
  if (event.key === "g" || event.key === "G") {
    hidePicaGrid();
  }
});

window.addEventListener("blur", () => {
  hidePicaGrid();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") {
    hidePicaGrid();
  }
});

bindScrub(press, false);
bindScrub(foldButton, true);

/**
 * Reports whether a pointer landed on a control or the proof, which should keep its own
 * behavior instead of dragging the book.
 *
 * `target` is the event target. Returns true when a pointer landed on a control or the proof,
 * which should keep its own behavior instead of dragging the book. Does not change the page.
 */
function controlTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest("input, textarea, select, button, a, label, #proof"));
  // A control or the proof keeps its own click instead of dragging the book.
}

volumeFrame.addEventListener("dblclick", (event) => {
  if (!(event.target instanceof Element)) {
    return;
  }

  if (event.target.closest("input, textarea, select")) {
    return;
  }

  if (event.target.closest("button") && !event.target.closest("#rotate")) {
    return;
  }

  pose.x = 0;
  pose.y = 0;
  pose.rx = 0;
  pose.ry = 0;
  applyPose(true);
});

volumeFrame.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || drag) {
    return;
  }

  if (!(event.target instanceof Element)) {
    return;
  }

  const onRotate = Boolean(event.target.closest("#rotate"));
  if (controlTarget(event.target) && !onRotate) {
    return;
  }

  if (view === "sheet" && event.target.closest("#press")) {
    return;
  }

  event.preventDefault();
  drag = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    ox: pose.x,
    oy: pose.y,
    orx: pose.rx,
    ory: pose.ry,
    orbit: event.altKey || onRotate,
    moved: false,
  };
  volumeFrame.classList.add("is-dragging");
  volumeFrame.setPointerCapture(event.pointerId);
});

volumeFrame.addEventListener("pointermove", (event) => {
  if (!drag || event.pointerId !== drag.id) {
    return;
  }

  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) {
    return;
  }

  drag.moved = true;
  if (drag.orbit) {
    pose.ry = clampTo(drag.ory + dx * 0.35, -46, 46);
    pose.rx = clampTo(drag.orx + dy * 0.25, -28, 28);
  } else {
    pose.x = drag.ox + dx;
    pose.y = drag.oy + dy;
  }

  applyPose(false);
  keepOnScreen();
});

/**
 * Ends a drag of the book. A click that never moved, on the closed cover, opens the book.
 *
 * `event` is the pointer release. Returns nothing. Ends a drag of the book. A click that never
 * moved, on the closed cover, opens the book.
 */
function endDrag(event: PointerEvent): void {
  if (!drag || event.pointerId !== drag.id) {
    return;
  }

  const moved = drag.moved;
  drag = null;
  volumeFrame.classList.remove("is-dragging");
  if (!moved && view === "closed" && event.target instanceof Element && event.target.closest("#closed-board")) {
    setView("book");
  }
  // A click that never moved, on the closed cover, opens the book.
}

volumeFrame.addEventListener("pointerup", endDrag);
volumeFrame.addEventListener("pointercancel", endDrag);

let audioCtx: AudioContext | null = null;
let coinsApart = false;

type Spot = { x: number; y: number };
const coinSpot: { a: Spot; b: Spot } = {
  a: { x: 0, y: 0 },
  b: { x: 0, y: 0 },
};

type CoinDrag = {
  id: number;
  el: HTMLButtonElement;
  spot: Spot;
  ox: number;
  oy: number;
  px: number;
  py: number;
};

let coinDrag: CoinDrag | null = null;

/**
 * Returns one shared audio context, creating it on first use. Browsers without that API get
 * null.
 *
 * Takes no parameters. Returns one shared audio context, creating it on first use. Browsers
 * without that API get null.
 */
function audioContext(): AudioContext | null {
  if (typeof window.AudioContext !== "function") {
    return null;
  }

  if (!audioCtx) {
    audioCtx = new window.AudioContext();
  }

  // One context is shared so later sounds do not each ask the browser for audio.

  return audioCtx;
}

/**
 * Resumes a suspended audio context, then starts the room ambience when sound is on.
 *
 * Takes no parameters. Returns nothing. Resumes a suspended audio context, then starts the room
 * ambience when sound is on. A blocked context does not stop the picture.
 */
function resumeAudio(): void {
  const ctx = audioContext();
  if (!ctx) {
    return;
  }

  /**
   * Starts the room ambience once the context can play, and skips it while sound is muted.
   *
   * Takes no parameters. Returns nothing. Starts the room ambience once the context can play,
   * and skips it while sound is muted.
   */
  const begin = (): void => {
    if (soundMuted()) {
      return;
    }

    startAmbience(ctx).catch(() => undefined);
  };
  if (ctx.state === "suspended") {
    // A blocked context must not stop the picture.
    ctx.resume().then(begin).catch(() => undefined);
    return;
    // A blocked context must not stop the picture.
  }

  begin();
}

/**
 * Labels the sound button to match whether the room is muted.
 *
 * Takes no parameters. Returns nothing. Labels the sound button to match whether the room is
 * muted.
 */
function paintSoundToggle(): void {
  const off = soundMuted();
  soundToggle.textContent = off ? "Sound off" : "Sound on";
  // The label names the current state, and the title names the next action.
  soundToggle.title = off ? "Turn the room sounds on" : "Turn the room sounds off";
}

/**
 * Plays a short sound for a hall action. A recording is used when it plays; otherwise the
 * door, clink, steps, stamp, mug, and a noise burst are synthesized. Muted or unready audio
 * does nothing.
 *
 * `kind` is the hall action. Returns nothing. Plays a short sound. A recording is used when it
 * plays; otherwise the door, clink, steps, stamp, mug, and a noise burst are synthesized. Muted
 * or unready audio does nothing.
 */
function burst(kind: "rustle" | "quill" | "clink" | "mug" | "stamp" | "wing" | "step" | "crackle" | "coin" | "door"): void {
  const ctx = audioContext();
  if (!ctx || ctx.state !== "running" || soundMuted()) {
    return;
  }

  if ((kind === "quill" || kind === "coin" || kind === "wing" || kind === "step" || kind === "stamp" || kind === "rustle" || kind === "clink") && playFoley(kind)) {
    return;
  }

  // A recording is used when it plays; otherwise the sound is synthesized below.

  if (kind === "coin") {
    return;
  }

  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  if (kind === "door") {
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.2, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    const thud = ctx.createOscillator();
    thud.type = "sine";
    thud.frequency.setValueAtTime(110, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    thud.connect(gain);
    thud.start(now);
    thud.stop(now + 0.34);
    const latch = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latch.type = "triangle";
    latch.frequency.setValueAtTime(420, now + 0.05);
    latchGain.gain.setValueAtTime(0.0001, now + 0.05);
    latchGain.gain.exponentialRampToValueAtTime(0.07, now + 0.06);
    latchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    latch.connect(latchGain);
    latchGain.connect(ctx.destination);
    latch.start(now + 0.05);
    latch.stop(now + 0.18);
    return;
  }

  if (kind === "clink") {
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    const high = ctx.createOscillator();
    const low = ctx.createOscillator();
    high.type = "triangle";
    low.type = "sine";
    high.frequency.setValueAtTime(1560, now);
    low.frequency.setValueAtTime(980, now);
    high.connect(gain);
    low.connect(gain);
    high.start(now);
    low.start(now);
    high.stop(now + 0.18);
    low.stop(now + 0.18);
    return;
  }

  if (kind === "step" || kind === "crackle") {
    const length = kind === "step" ? 0.07 : 0.11;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * length));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = kind === "step" ? 160 + Math.random() * 90 : 900 + Math.random() * 700;
    filter.Q.value = kind === "step" ? 0.7 : 0.5;
    const level = kind === "step" ? 0.14 : 0.045;
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    noise.connect(filter);
    filter.connect(gain);
    noise.start(now);
    return;
  }

  if (kind === "stamp") {
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.24);
    return;
  }

  if (kind === "mug") {
    // Two wet gulps: a low thump, then a softer one, with a little air.
    /**
     * Shapes one gulp of the mug: a little low noise and a falling tone. The drink plays two of
     * these.
     *
     * `at` is the audio time and `level` is the gulp loudness. Returns nothing. Shapes one gulp
     * of the mug: a little low noise and a falling tone. The drink plays two of these.
     */
    const glug = (at: number, level: number): void => {
      const g = ctx.createGain();
      g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(level, at + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
      const frames = Math.floor(ctx.sampleRate * 0.2);
      const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < frames; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(420, at);
      filter.frequency.exponentialRampToValueAtTime(140, at + 0.16);
      const tone = ctx.createOscillator();
      tone.type = "sine";
      tone.frequency.setValueAtTime(180, at);
      tone.frequency.exponentialRampToValueAtTime(70, at + 0.16);
      noise.connect(filter);
      filter.connect(g);
      tone.connect(g);
      noise.start(at);
      tone.start(at);
      noise.stop(at + 0.22);
      tone.stop(at + 0.22);
    };
    glug(now, 0.22);
    glug(now + 0.18, 0.12);
    // Two gulps: a louder pull, then a softer one.
    return;
  }

  const length = kind === "quill" ? 0.035 : kind === "wing" ? 0.32 : 0.15;
  const frames = Math.max(1, Math.floor(ctx.sampleRate * length));
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = kind === "quill" ? "highpass" : "bandpass";
  filter.frequency.value = kind === "quill" ? 2400 : kind === "wing" ? 480 : 860;
  const level = kind === "quill" ? 0.07 : kind === "wing" ? 0.14 : 0.11;
  gain.gain.setValueAtTime(level, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
  noise.connect(filter);
  filter.connect(gain);
  noise.start(now);
  if (kind === "wing") {
    const flap = ctx.createOscillator();
    const flapGain = ctx.createGain();
    flap.type = "sine";
    flap.frequency.setValueAtTime(86, now);
    flapGain.gain.setValueAtTime(0.06, now);
    flapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    flap.connect(flapGain);
    flapGain.connect(ctx.destination);
    flap.start(now);
    flap.stop(now + 0.3);
  }
}

/**
 * Measures the caret in the paragraph and moves the quill image to that point. The image and
 * the measuring mirror stay hidden.
 *
 * Takes no parameters. Returns nothing. Measures the caret in the paragraph and moves the quill
 * image to that point. The image and the measuring mirror stay hidden.
 */
function placeQuill(): void {
  quill.hidden = true;
  quillMirror.hidden = true;
  if (paragraphInput.clientWidth === 0) {
    return;
  }

  // A hidden field has no caret box to measure.

  const style = window.getComputedStyle(paragraphInput);
  quillMirror.style.fontFamily = style.fontFamily;
  quillMirror.style.fontSize = style.fontSize;
  quillMirror.style.fontWeight = style.fontWeight;
  quillMirror.style.fontStyle = style.fontStyle;
  quillMirror.style.lineHeight = style.lineHeight;
  quillMirror.style.letterSpacing = style.letterSpacing;
  quillMirror.style.width = paragraphInput.clientWidth + "px";
  quillMirror.style.left = paragraphInput.offsetLeft + "px";
  quillMirror.style.top = paragraphInput.offsetTop + "px";
  const end = paragraphInput.selectionStart ?? paragraphInput.value.length;
  const text = paragraphInput.value.slice(0, end);
  const mark = document.createElement("span");
  mark.textContent = "\u200b";
  quillMirror.replaceChildren(document.createTextNode(text), mark);
  const nibX = quill.offsetWidth * 0.46;
  const nibY = quill.offsetHeight * 0.58;
  quill.style.left = (paragraphInput.offsetLeft + mark.offsetLeft - nibX).toFixed(1) + "px";
  quill.style.top = (paragraphInput.offsetTop + mark.offsetTop - nibY).toFixed(1) + "px";
}

/**
 * Gives the paragraph the open book's height and remeasures the quill. A hidden book, or a
 * page being captured, is left alone.
 *
 * Takes no parameters. Returns nothing. Gives the paragraph the open book's height and
 * remeasures the quill. A hidden book, or a page being captured, is left alone.
 */
function growParagraph(): void {
  if (openBook.hidden || volume.classList.contains("is-capture")) {
    return;
  }

  paragraphInput.style.height = "100%";
  placeQuill();
  // The paragraph fills the open book, then the quill is measured again.
}

/**
 * Plays the wing and the hall's raven arrival. Reduced motion resolves without either.
 *
 * Takes no parameters. Returns when the arrival finishes. Plays the wing and the hall's raven
 * arrival. Reduced motion resolves without either.
 */
function playArrival(): Promise<void> {
  arrival.classList.remove("is-playing", "is-break");
  arrival.hidden = true;
  if (prefersReducedMotion()) {
    return Promise.resolve();
  }

  burst("wing");
  return hall.arrive();
  // Reduced motion skips both the wing and the hall arrival.
}

/**
 * Plays the wing sound and hands the closed book to the raven.
 *
 * Takes no parameters. Returns nothing. Plays the wing sound and hands the closed book to the
 * raven.
 */
function flyRaven(): void {
  burst("wing");
  raven.hidden = true;
  stage.classList.remove("is-to-window");
  closedBook.classList.remove("is-carried");
  void hall.handToRaven();
}

/**
 * Moves a coin to a point on the table.
 *
 * `el` is the coin and `spot` is its table point. Returns nothing. Moves the coin to that
 * point.
 */
function placeCoin(el: HTMLElement, spot: Spot): void {
  el.style.transform = "translate(" + spot.x.toFixed(1) + "px, " + spot.y.toFixed(1) + "px)";
}

/**
 * Clinks and pushes the coins apart when they meet after having been separated. Coins that are
 * already overlapping do not clink again until they part.
 *
 * `event` is the pointer that moved a coin. Returns nothing. Clinks and pushes the coins apart
 * when they meet after having been separated. Coins that are already overlapping do not clink
 * again until they part.
 */
function knockCoins(event: PointerEvent): void {
  const ar = coinA.getBoundingClientRect();
  const br = coinB.getBoundingClientRect();
  const ax = ar.left + ar.width / 2;
  const ay = ar.top + ar.height / 2;
  const bx = br.left + br.width / 2;
  const by = br.top + br.height / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  const need = 108;
  if (dist >= need) {
    coinsApart = true;
    return;
  }

  if (!coinsApart) {
    return;
  }

  // Coins that are already overlapping do not clink again until they part.

  coinsApart = false;
  burst("clink");
  const len = dist || 1;
  const push = (need - dist) / 2 + 22;
  const ux = dx / len || 1;
  const uy = dy / len;
  coinSpot.a.x -= ux * push;
  coinSpot.a.y -= uy * push;
  coinSpot.b.x += ux * push;
  coinSpot.b.y += uy * push;
  if (coinDrag) {
    coinDrag.ox = coinDrag.spot.x;
    coinDrag.oy = coinDrag.spot.y;
    coinDrag.px = event.clientX;
    coinDrag.py = event.clientY;
  }

  placeCoin(coinA, coinSpot.a);
  placeCoin(coinB, coinSpot.b);
}

/**
 * Drags this coin with the pointer and checks for a clink as it moves.
 *
 * `el` is the coin button and `spot` is its table point. Returns nothing. Drags this coin with
 * the pointer and checks for a clink as it moves.
 */
function bindCoin(el: HTMLButtonElement, spot: Spot): void {
  el.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) {
      return;
    }

    resumeAudio();
    coinDrag = {
      id: event.pointerId,
      el,
      spot,
      ox: spot.x,
      oy: spot.y,
      px: event.clientX,
      py: event.clientY,
    };
    el.classList.add("is-held");
    el.setPointerCapture(event.pointerId);
    // Capture keeps the drag even if the pointer leaves the coin.
  });
  el.addEventListener("pointermove", (event) => {
    if (!coinDrag || coinDrag.el !== el || coinDrag.id !== event.pointerId) {
      return;
    }

    spot.x = coinDrag.ox + (event.clientX - coinDrag.px);
    spot.y = coinDrag.oy + (event.clientY - coinDrag.py);
    placeCoin(el, spot);
    knockCoins(event);
  });
  /**
   * Lets go of the coin when that pointer is released or cancelled.
   *
   * `event` is the pointer release or cancel. Returns nothing. Lets go of the coin when that
   * pointer is released or cancelled.
   */
  const end = (event: PointerEvent): void => {
    if (!coinDrag || coinDrag.id !== event.pointerId) {
      return;
    }

    coinDrag = null;
    el.classList.remove("is-held");
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}

bindCoin(coinA, coinSpot.a);
bindCoin(coinB, coinSpot.b);

const twistGlyphs = "abcdefghijklmnopqrstuvwxyz";

/**
 * Picks a different letter and keeps the original case, so a twisted keystroke is not the
 * character that was typed.
 *
 * `ch` is the typed character. Returns a different letter and keeps the original case, so a
 * twisted keystroke is not the character that was typed. Does not change the page.
 */
function differentGlyph(ch: string): string {
  const lower = ch.toLowerCase();
  let next = twistGlyphs[Math.floor(Math.random() * twistGlyphs.length)] ?? "m";
  if (next === lower) {
    next = next === "m" ? "n" : "m";
  }

  // A twisted keystroke must not be the character that was typed.

  if (ch !== lower && ch === ch.toUpperCase()) {
    return next.toUpperCase();
  }

  return next;
}

/**
 * Rewrites about two of every five characters as a different letter.
 *
 * `text` is the inserted text. Returns a copy with about two of every five characters rewritten
 * as a different letter. Does not change the page.
 */
function twistTyped(text: string): string {
  let out = "";
  for (const ch of text) {
    if (Math.random() < 0.4) {
      out += differentGlyph(ch);
    } else {
      out += ch;
    }
    // About two of every five characters are rewritten.
  }

  return out;
}

/**
 * While the reader is drinking, replaces a plain text insert with twisted letters. An ongoing
 * composition, or any other input, is left alone.
 *
 * `event` is the beforeinput event. Returns nothing. While the reader is drinking, replaces a
 * plain text insert with twisted letters. An ongoing composition, or any other input, is left
 * alone.
 */
function onTwist(event: Event): void {
  if (!(event instanceof InputEvent) || event.isComposing || event.inputType !== "insertText" || !event.data) {
    return;
  }

  if (!hall.drinking()) {
    return;
  }

  const el = event.target;
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) {
    return;
  }

  const next = twistTyped(event.data);
  if (next === event.data) {
    return;
  }

  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  event.preventDefault();
  el.setRangeText(next, start, end, "end");
  el.dispatchEvent(new Event("input", { bubbles: true }));
  // The twisted insert replaces the typed text, then the field reports the change.
}

paragraphInput.addEventListener("beforeinput", onTwist);
titleInput.addEventListener("beforeinput", onTwist);

paragraphInput.addEventListener("input", () => {
  growParagraph();
  paintHallInk();
});
paragraphInput.addEventListener("wheel", (event) => {
  hall.scrollInk(event.deltaY);
});
titleInput.addEventListener("input", () => {
  paintHallInk();
});
paragraphInput.addEventListener("keyup", () => {
  placeQuill();
  paintHallInk();
});
paragraphInput.addEventListener("click", () => {
  placeQuill();
  paintHallInk();
});
titleInput.addEventListener("keyup", paintHallInk);
titleInput.addEventListener("click", paintHallInk);
quill.addEventListener("load", placeQuill);

mug.addEventListener("click", () => {
  resumeAudio();
  hall.drink();
});

proofLink.addEventListener("copy", () => {
  flyRaven();
});

/**
 * Hides the send panel.
 *
 * Takes no parameters. Returns nothing. Hides the send panel.
 */
function hideSend(): void {
  sendPanel.hidden = true;
}

/**
 * Closes the friends panel and marks its button collapsed.
 *
 * Takes no parameters. Returns nothing. Closes the friends panel and marks its button
 * collapsed.
 */
function closePopups(): void {
  friendsPanel.hidden = true;
  friendsOpen.setAttribute("aria-expanded", "false");
}

/**
 * Opens the send panel with the current friend choices and closes the friends list.
 *
 * Takes no parameters. Returns nothing. Opens the send panel with the current friend choices
 * and closes the friends list.
 */
function showSendStep(): void {
  paintSendChoices();
  friendsPanel.hidden = true;
  sendPanel.hidden = false;
  // Sending uses the current friend list, so the friends panel is closed first.
}

/**
 * Rebuilds the send targets and the friend list. The test friend can be chosen but not
 * removed.
 *
 * Takes no parameters. Returns nothing. Rebuilds the send targets and the friend list. The test
 * friend can be chosen but not removed.
 */
function paintSendChoices(): void {
  friendPicks.replaceChildren();
  friendList.replaceChildren();
  const choices = sendRecipients();
  sendEmpty.hidden = choices.length > 0;
  friendsEmpty.hidden = choices.length > 0;
  for (const choice of choices) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = choice.label;
    const named = (choice.note ?? "").length > 0;
    button.title = named
      ? "Send this scroll to " + choice.label + " (" + formatPublicId(choice.id) + ")"
      : "Send this scroll to " + choice.label;
    button.setAttribute("aria-pressed", choice.id === selectedRecipient() ? "true" : "false");
    button.addEventListener("click", () => {
      selectRecipient(choice.id === selectedRecipient() ? null : choice.id);
      paintSendChoices();
    });
    item.append(button);
    friendPicks.append(item);

    const listed = document.createElement("li");
    if (isTestFriend(choice, testCabin)) {
      listed.textContent = friendLine(choice);
    } else {
      // The test friend can be chosen but not removed.
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = friendLine(choice);
      remove.title = "Remove " + choice.label;
      remove.setAttribute("aria-label", "Remove " + friendLine(choice));
      remove.addEventListener("click", () => {
        forgetFriend(choice.id).catch(() => {
          say("The friend could not be removed.");
        });
      });
      listed.append(remove);
    }
    friendList.append(listed);
  }
}

onSendRecipients(() => {
  paintSendChoices();
});

/**
 * Deletes the scroll that was just sent, clears it from the desk, and repaints the shelf.
 *
 * Takes no parameters. Returns nothing. Deletes the scroll that was just sent, clears it from
 * the desk, and repaints the shelf.
 */
async function dropSentDraft(): Promise<void> {
  const id = draftIdFromHash();
  hall.finishSend(true);
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  tableSealed = false;
  sealStep = "";
  hideWriting();
  applyBook(emptyBook());
  if (id.length > 0) {
    await fetch("/drafts/" + id, {
      method: "DELETE",
      // The sent scroll leaves this library; the friend now holds the letter.
      headers: {
        Accept: "application/json",
        "X-Quoin-Request": "1",
      },
      credentials: "same-origin",
    });
  }

  const listed = await fetch("/drafts", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (listed.ok) {
    const rows = await listedDrafts(await listed.json());
    if (rows) {
      paintShelves(rows);
    }
  }

  syncBar();
}

/**
 * Has the raven carry the sealed scroll to the chosen friend. If the send fails, the scroll
 * stays on the desk.
 *
 * Takes no parameters. Returns nothing. Has the raven carry the sealed scroll to the chosen
 * friend. If the send fails, the scroll stays on the desk.
 */
async function playSend(): Promise<void> {
  resumeAudio();
  const recipient = selectedRecipient();
  if (!recipient) {
    say("Choose a friend, or add one by id.");
    return;
  }

  hideWriting();
  sealStep = "";
  tableSealed = true;
  sendPanel.hidden = true;
  syncBar();
  await hall.deliverScroll();
  const sent = await notifySent(recipient);
  if (!sent) {
    hall.finishSend(false);
    sealStep = "after";
    tableSealed = true;
    syncBar();
    fail("The raven could not take it.");
    return;
  }

  // A failed send leaves the sealed scroll on the desk.

  const carriedName = titleInput.value.trim() || scrollName.value.trim();
  await dropSentDraft();
  notice(deliveryNotice(carriedName));
}

friendsOpen.addEventListener("click", () => {
  const open = friendsPanel.hidden;
  closePopups();
  sendPanel.hidden = true;
  friendsPanel.hidden = !open;
  friendsOpen.setAttribute("aria-expanded", friendsPanel.hidden ? "false" : "true");
  paintSendChoices();
});

let sessionBackup: KeyBackup | null = null;
let sessionPhrase = "";

/**
 * Seals the session backup with the twelve words and, when a passkey secret is present, with
 * that secret too, then stores the blob.
 *
 * Takes no parameters. Returns true when the blob was stored. Seals the session backup with the
 * twelve words and, when a passkey secret is present, with that secret too.
 */
async function storeBackupBlob(): Promise<boolean> {
  if (!sessionBackup || sessionPhrase.length === 0) {
    return false;
  }

  const phraseSeal = await sealBackup(sessionBackup, sessionPhrase);
  const secret = currentPrf();
  const prfSeal = secret ? await sealWithRaw(sessionBackup, secret) : "";
  return putCipherBlob("/identity/backup", packStoredBackup(phraseSeal, prfSeal));
  // The passkey seal is stored only when a secret is already in hand.
}

/**
 * Rewrites the stored backup once a passkey secret exists, so the passkey can open it later.
 *
 * Takes no parameters. Returns nothing. Rewrites the stored backup once a passkey secret
 * exists, so the passkey can open it later.
 */
async function refreshPrfBackup(): Promise<void> {
  if (!sessionBackup || !currentPrf()) {
    return;
  }

  await storeBackupBlob();
  // Rewrite the backup once the passkey secret exists, so the passkey can open it later.
}

/**
 * Seals a fresh key export, stores it, and shows the twelve words until the reader confirms
 * they are written down.
 *
 * Takes no parameters. Returns nothing. Seals a fresh key export, stores it, and shows the
 * twelve words until the reader confirms they are written down.
 */
async function offerBackup(): Promise<void> {
  const fresh = takeFreshExport();
  if (!fresh) {
    return;
  }

  sessionBackup = {
    encPkcs8: encodeBase64Url(new Uint8Array(fresh.encPkcs8)),
    signPkcs8: encodeBase64Url(new Uint8Array(fresh.signPkcs8)),
  };
  sessionPhrase = recoveryPhrase();
  const saved = await storeBackupBlob();
  if (!saved) {
    say("The backup could not be stored.");
    return;
  }

  backupWords.textContent = sessionPhrase;
  backupPanel.hidden = false;
  say("Write the twelve words down. Quoin never collects them, and they will not be shown again.");
  // Setup waits here until the reader confirms the words are written down.
  await new Promise<void>((resolve) => {
    /**
     * Hides the twelve words and lets library setup continue after the reader confirms they are
     * written down.
     *
     * Takes no parameters. Returns nothing. Hides the twelve words and lets library setup
     * continue after the reader confirms they are written down.
     */
    const finish = (): void => {
      backupDone.removeEventListener("click", finish);
      backupPanel.hidden = true;
      backupWords.textContent = "";
      resolve();
    };
    backupDone.addEventListener("click", finish);
  });
}

/**
 * Uses a saved friend's name for a public id, or the id itself when that person is not in the
 * list.
 *
 * `publicId` is the library id. Returns a saved friend's name, or the formatted id when that
 * person is not in the list. Does not change the page.
 */
function friendName(publicId: string): string {
  const found = sendRecipients().find((person) => barePublicId(person.id) === barePublicId(publicId));
  return found?.label ?? formatPublicId(publicId);
}

/**
 * Adds a status after a spine's title, and keeps the original title so a later status can
 * replace it.
 *
 * `draftId` is the spine and `label` is the status. Returns nothing. Adds the status after the
 * spine's title, and keeps the original title so a later status can replace it.
 */
function markShelf(draftId: string, label: string): void {
  const button = document.querySelector<HTMLButtonElement>(".shelf-scroll[data-id='" + draftId + "']");
  if (!button) {
    return;
  }

  if (!button.dataset.baseLabel) {
    button.dataset.baseLabel = (button.textContent ?? "").replace(/ — With .*$/, "");
  }

  // Keep the original title so a later status can replace the previous one.

  const base = button.dataset.baseLabel ?? "";
  button.textContent = label.length > 0 ? base + " — " + label : base;
}

/**
 * Reads the draft id this tab stored for a letter, or empty when that storage is unavailable.
 *
 * `letterId` is the letter. Returns the draft id this tab stored for it, or empty when that
 * storage is unavailable. Does not change storage.
 */
function shelfDraftFor(letterId: string): string {
  try {
    return sessionStorage.getItem("quoin-shelf:" + letterId) ?? "";
  } catch {
    return "";
  }
}

/**
 * Checks for letters, lists ravens that are waiting, and marks the owner's shelf with who is
 * holding each sent scroll.
 *
 * Takes no parameters. Returns nothing. Checks for letters, lists ravens that are waiting, and
 * marks the owner's shelf with who is holding each sent scroll.
 */
async function watchInbox(): Promise<void> {
  const keys = identityKeys;
  if (!keys) {
    return;
  }

  const letters = await listLetters();
  const waiting = letters.filter((letter) => {
    if (barePublicId(letter.holderPublicId) !== keys.publicId || !letter.inFlight) {
      return false;
    }

    try {
      return sessionStorage.getItem("quoin-dismiss:" + letter.id) !== "1";
    } catch {
      return true;
    }
    // A dismissed arrival stays hidden for this tab; refused storage still shows it.
  });
  arrivalId = waiting[0]?.id ?? "";
  ravenArrival.hidden = waiting.length === 0;
  ravenArrival.textContent = waiting.length > 1 ? waiting.length + " ravens have arrived" : "A raven has arrived";
  waitingLabel.hidden = waiting.length === 0;
  waitingList.replaceChildren();
  for (const letter of waiting) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const fromId = barePublicId(letter.ownerPublicId) === keys.publicId ? letter.peerPublicId : letter.ownerPublicId;
    button.textContent = "From " + friendName(fromId);
    button.title = "Open this sealed scroll";
    button.addEventListener("click", () => {
      void openArrival(letter.id);
    });
    item.append(button);
    waitingList.append(item);
  }
  const openId = heldScroll?.id ?? "";
  const openLetter = openId.length > 0
    ? letters.find((letter) => letter.id === openId && barePublicId(letter.holderPublicId) === keys.publicId && !letter.inFlight)
    : undefined;
  const foreign = letters.find((letter) => barePublicId(letter.holderPublicId) === keys.publicId && barePublicId(letter.ownerPublicId) !== keys.publicId && !letter.inFlight);
  heldLetter = openLetter ?? foreign ?? null;
  const iOwn = heldLetter !== null && barePublicId(heldLetter.ownerPublicId) === keys.publicId;
  sendBackButton.hidden = heldLetter === null || (iOwn && heldLetter.permission === "read");
  sendBackButton.textContent = iOwn ? "Send to friend" : "Send it back";
  sendBackButton.title = iOwn
    ? "Send this scroll to your friend. Earlier writing stays as it was."
    : "Add what you are allowed to add, then send the scroll back. Earlier writing stays as it was.";
  for (const letter of letters) {
    if (barePublicId(letter.ownerPublicId) !== keys.publicId) {
      continue;
    }

    const draftId = shelfDraftFor(letter.id);
    if (draftId.length === 0) {
      continue;
    }

    const heldByOwner = barePublicId(letter.holderPublicId) === keys.publicId;
    markShelf(draftId, holderShelfLabel(letter.inFlight, heldByOwner, friendName(letter.holderPublicId)));
  }
}

/**
 * Sends the sealed scroll to the chosen friend at the selected read or append permission, and
 * labels the shelf while the raven has it.
 *
 * `recipientId` is the chosen friend. Returns true when the letter was sent. Sends the sealed
 * scroll at the selected read or append permission, and labels the shelf while the raven has
 * it.
 */
setAfterSend(async (recipientId) => {
  const keys = identityKeys;
  if (!keys || !recipientId || !lastSeal) {
    return false;
  }

  const chosen = document.querySelector<HTMLInputElement>("input[name=permission]:checked");
  const mode = chosen?.value === "append" ? "append" : "read";
  const keyResponse = await fetch("/keys/" + encodeURIComponent(recipientId), { headers: { Accept: "application/json" } });
  if (!keyResponse.ok) {
    return false;
  }

  const keyBody: unknown = await keyResponse.json();
  const encText = keyBody && typeof keyBody === "object" && typeof (keyBody as { encPublicKey?: unknown }).encPublicKey === "string"
    ? (keyBody as { encPublicKey: string }).encPublicKey
    : "";
  const resolvedId = keyBody && typeof keyBody === "object" && typeof (keyBody as { publicId?: unknown }).publicId === "string"
    ? barePublicId((keyBody as { publicId: string }).publicId)
    : barePublicId(recipientId);
  const theirKey = await importEncPublic(base64UrlDecode(encText));
  const canonical = currentCanonical();
  const hash = canonical ? await sha256Hex(new TextEncoder().encode(canonical)) : lastSeal.hash;
  const wrapped = canonical
    ? await encryptFor(canonical, [
      { publicId: keys.publicId, publicKey: keys.encPublicKey },
      { publicId: resolvedId, publicKey: theirKey },
    ])
    : JSON.parse(lastSeal.envelope);
  // Wrap the current writing to both libraries when it can be read; otherwise send the stored seal.
  const letterId = await sendLetter(keys, resolvedId, mode as PermissionName, hash, JSON.stringify(wrapped));
  if (!letterId) {
    return false;
  }

  const draftId = draftIdFromHash();
  if (draftId.length > 0) {
    try {
      sessionStorage.setItem("quoin-shelf:" + letterId, draftId);
    } catch {
      // The label still shows for this page view.
    }

    markShelf(draftId, "With the raven");
  }

  notice(mode === "read" ? "With the raven. They can read it." : "With the raven.");
  return true;
});

/**
 * Decrypts the friend list stored for this key. A missing or unreadable list is empty.
 *
 * `keys` are this library's keys. Returns the decrypted friend list. A missing or unreadable
 * list is empty. Does not change the page.
 */
async function readFriends(keys: IdentityKeys): Promise<FriendRow[]> {
  const stored = await getCipherBlob("/friends");
  if (!stored) {
    return [];
  }

  try {
    const envelope = readEnvelope(JSON.parse(new TextDecoder().decode(base64UrlDecode(stored))));
    if (!envelope) {
      return [];
    }

    const text = await decryptEnvelope(envelope, keys);
    return parseFriends(JSON.parse(text));
  } catch {
    return [];
  }
  // A missing or unreadable list is treated as empty.
}

/**
 * Encrypts the friend list for this library's key and stores it.
 *
 * `keys` are this library's keys and `people` is the friend list. Returns true when the
 * encrypted list was stored.
 */
async function storeFriends(keys: IdentityKeys, people: FriendRow[]): Promise<boolean> {
  const envelope = await encryptFor(JSON.stringify(people), [{ publicId: keys.publicId, publicKey: keys.encPublicKey }]);
  return putCipherBlob("/friends", encodeBase64Url(new TextEncoder().encode(JSON.stringify(envelope))));
}

/**
 * Publishes the friend list to the send picker, including the test cabin when one is loaded.
 *
 * `people` is the friend list. Returns nothing. Publishes it to the send picker, including the
 * test cabin when one is loaded.
 */
function presentFriends(people: FriendRow[]): void {
  setSendRecipients(mergeTestFriend(people, testCabin));
  // The test cabin is offered when this machine has one, without storing it as a friend.
}

/**
 * Loads the test cabin and the stored friends for the signed-in key.
 *
 * Takes no parameters. Returns nothing. Loads the test cabin and the stored friends for the
 * signed-in key.
 */
async function loadFriends(): Promise<void> {
  const keys = identityKeys;
  if (!keys) {
    return;
  }

  testCabin = await loadTestFriend();
  presentFriends(await readFriends(keys));
  // Load the local test cabin first so it can be merged into the send list.
}

/**
 * Collects encryption keys for this browser and the other people on the letter, so an update
 * can be read by all of them.
 *
 * `letter` is the held letter and `keys` are this browser's keys. Returns encryption keys for
 * this browser and the other people on the letter, or null when a key cannot be fetched. Does
 * not send the letter.
 */
async function readerKeys(
  letter: LetterView,
  keys: IdentityKeys,
): Promise<Array<{ publicId: string; publicKey: CryptoKey }> | null> {
  const readers = [{ publicId: keys.publicId, publicKey: keys.encPublicKey }];
  for (const id of [letter.ownerPublicId, letter.peerPublicId]) {
    const bare = barePublicId(id);
    if (bare.length === 0 || readers.some((reader) => reader.publicId === bare)) {
      continue;
    }

    const publicKey = await authorKey(bare);
    if (!publicKey) {
      return null;
    }

    // Every reader on the letter must be able to open the next update.

    readers.push({ publicId: bare, publicKey });
  }

  return readers;
}

/**
 * Looks up a public id, adds that library to the friend list, and stores the list.
 * A blank field says so and does not ask the server. This library's own id says
 * so and is not stored as a friend.
 *
 * `source` is the id field, defaulting to the friends panel, and `note` is an optional name.
 * Returns nothing. Looks up the public id, adds that library, and stores the list. A blank
 * field says so and does not ask the server. This library's own id says so and is not stored as
 * a friend.
 */
async function rememberFriend(source: HTMLInputElement = friendIdInput, note: string | null = null): Promise<void> {
  const keys = await ensureIdentity();
  if (!keys) {
    return;
  }

  if (friendIdBlank(source.value)) {
    say(blankFriendLine());
    return;
  }

  if (friendIdSelf(source.value, keys.publicId)) {
    say(ownFriendLine());
    return;
  }

  // This library's own id is not stored as a friend.

  const typed = barePublicId(source.value);
  const response = await fetch("/keys/" + encodeURIComponent(typed), { headers: { Accept: "application/json" } });
  if (!response.ok) {
    say("No library uses that id.");
    return;
  }

  const people = upsertFriend(await readFriends(keys), typed, note);
  const saved = await storeFriends(keys, people);
  if (!saved) {
    say("The friend list could not be saved.");
    return;
  }

  const added = people.find((person) => person.id === typed);
  presentFriends(people);
  source.value = "";
  if (source === friendIdInput) {
    friendNoteInput.value = "";
  }

  say("Added " + (added?.label ?? formatPublicId(typed)) + ".");
}

/**
 * Removes a friend and stores the list. The test friend is left in place.
 *
 * `id` is the friend to remove. Returns nothing. Removes that friend and stores the list. The
 * test friend is left in place.
 */
async function forgetFriend(id: string): Promise<void> {
  const keys = identityKeys;
  if (!keys) {
    return;
  }

  if (isTestFriend({ id }, testCabin)) {
    return;
  }

  // The test friend stays on the list.

  const current = await readFriends(keys);
  const gone = current.find((person) => person.id === barePublicId(id));
  if (!gone) {
    return;
  }

  const people = removeFriend(current, id);
  const saved = await storeFriends(keys, people);
  if (!saved) {
    say("The friend could not be removed.");
    return;
  }

  presentFriends(people);
  say("Removed " + gone.label + ".");
}

addFriendButton.addEventListener("click", () => {
  rememberFriend(friendIdInput, friendNoteInput.value).catch(() => {
    say("The friend could not be added.");
  });
});

restoreKeys.addEventListener("click", () => {
  restoreWithWords().catch(() => {
    say("Something went wrong. Try again.");
  });
});

/**
 * Loads this library's shelf and opens the front door so the traveler can walk in.
 *
 * `status` is the status line. Returns nothing. Loads this library's shelf and opens the front
 * door so the traveler can walk in.
 */
async function openDoorOntoShelf(status: string): Promise<void> {
  const response = await fetch("/drafts", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  const rows = response.ok ? await listedDrafts(await response.json()) : null;
  const ready = rows ?? [];
  const shelfMessage = ready.length === 0 ? "This library has no scroll." : "";
  showAtGateSignedIn({ kind: "shelf", rows: ready, message: shelfMessage }, status);
  // The door opens onto the shelf that was just loaded.
}

/**
 * Opens the library backup with the twelve words and saves the keys in this browser. From the
 * signed-out gate, it signs in with the passkey first. A session that is already open skips
 * that prompt. Once the words unlock the key, the front door opens.
 *
 * Takes no parameters. Returns nothing. Opens the library backup with the twelve words and
 * saves the keys in this browser. From the signed-out gate, it signs in with the passkey first.
 * A session that is already open skips that prompt. Once the words unlock the key, the front
 * door opens.
 */
async function restoreWithWords(): Promise<void> {
  const phrase = restorePhrase.value;
  if (!gate.hidden && signOutButton.hidden) {
    const opened = await signIn();
    if (!opened) {
      return;
    }
  }

  const remote = await fetch("/identity", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (remote.status === 404) {
    say("Sign in with your passkey first, then enter the twelve words.");
    return;
  }

  if (!remote.ok) {
    say("Something went wrong. Try again.");
    return;
  }

  const remoteBody: unknown = await remote.json();
  const remoteId = isRecord(remoteBody) && typeof remoteBody.publicId === "string" ? barePublicId(remoteBody.publicId) : "";
  const sealed = await getCipherBlob("/identity/backup");
  if (!sealed) {
    say("There is no backup for this library. The words are shown once, when it is created.");
    return;
  }

  try {
    const stored = splitStoredBackup(sealed);
    // Sign-in already said it was done. Opening the backup is slow, so the
    // status must not stay on that finished sign-in line while this runs.
    say("Opening your scrolls.");
    const opened = await openBackup(stored.phrase, phrase);
    // Sign-in already finished; this line covers the slower backup open.
    const keys = await identityFromPkcs8(base64UrlDecode(opened.encPkcs8), base64UrlDecode(opened.signPkcs8));
    if (remoteId.length > 0 && keys.publicId !== remoteId) {
      say("These words belong to a different library.");
      return;
    }

    await saveIdentity(keys);
    identityKeys = keys;
    showPublicId(keys.publicId);
    beginInbox();
    await loadFriends();
    restorePhrase.value = "";
    if (!gate.hidden) {
      await openDoorOntoShelf("Your scrolls are unlocked on this browser.");
      return;
    }

    if (!enterHall.hidden && pendingGateEnter?.kind === "shelf") {
      const draftsResponse = await fetch("/drafts", {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (draftsResponse.ok) {
        const rows = await listedDrafts(await draftsResponse.json());
        if (rows) {
          paintShelves(rows);
          pendingGateEnter = { kind: "shelf", rows, message: "" };
        }
      }
    } else {
      await loadBookList();
    }

    say("Your scrolls are unlocked on this browser.");
  } catch {
    say("Those words did not open the backup.");
  }
}

unlockPasskey.addEventListener("click", () => {
  unlockWithPrf().catch(() => {
    say("The passkey could not open the scrolls.");
  });
});

/**
 * Opens the backup with the passkey secret and saves the keys here. A library sealed before
 * that secret existed asks for the twelve words.
 *
 * Takes no parameters. Returns nothing. Opens the backup with the passkey secret and saves the
 * keys here. A library sealed before that secret existed asks for the twelve words.
 */
async function unlockWithPrf(): Promise<void> {
  const remote = await fetch("/identity", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (remote.status === 404) {
    say("Sign in with your passkey first.");
    return;
  }

  if (!currentPrf()) {
    const optionsResponse = await fetch("/sessions/options", {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "X-Quoin-Request": "1" },
    });
    if (!optionsResponse.ok) {
      say("The passkey step was not finished.");
      return;
    }

    const publicKey = withPrf(assertionOptions(await optionsResponse.json()));
    if (!publicKey) {
      say("The passkey step was not finished.");
      return;
    }

    const asserted = await navigator.credentials.get({ publicKey });
    if (!(asserted instanceof PublicKeyCredential)) {
      say("This passkey cannot unlock the scrolls. Use the twelve words.");
      return;
    }

    rememberPrf(asserted);
  }

  const secret = currentPrf();
  const sealed = await getCipherBlob("/identity/backup");
  if (!secret || !sealed) {
    say("This passkey cannot unlock the scrolls. Use the twelve words.");
    return;
  }

  const stored = splitStoredBackup(sealed);
  if (stored.prf.length === 0) {
    say("This library was saved before the passkey could unlock it. Use the twelve words.");
    return;
  }

  // An older backup has no passkey seal, so the twelve words are required.

  try {
    const opened = await openWithRaw(stored.prf, secret);
    const keys = await identityFromPkcs8(base64UrlDecode(opened.encPkcs8), base64UrlDecode(opened.signPkcs8));
    await saveIdentity(keys);
    identityKeys = keys;
    showPublicId(keys.publicId);
    beginInbox();
    await loadFriends();
    if (!gate.hidden) {
      await openDoorOntoShelf("Your scrolls are unlocked on this browser.");
      return;
    }

    await loadBookList();
    say("Your scrolls are unlocked on this browser.");
  } catch {
    say("This passkey cannot unlock the scrolls. Use the twelve words.");
  }
}

/**
 * Fetches another library's encryption key so a letter can be sealed for them.
 *
 * `publicId` is the other library. Returns that library's encryption key, or null when it
 * cannot be fetched. Does not seal a letter.
 */
async function authorKey(publicId: string): Promise<CryptoKey | null> {
  const response = await fetch("/keys/" + encodeURIComponent(publicId), { headers: { Accept: "application/json" } });
  if (!response.ok) {
    return null;
  }

  const body: unknown = await response.json();
  const enc = body && typeof body === "object" && typeof (body as { encPublicKey?: unknown }).encPublicKey === "string"
    ? (body as { encPublicKey: string }).encPublicKey
    : "";
  if (enc.length === 0) {
    return null;
  }

  return importEncPublic(base64UrlDecode(enc));
  // A missing key means a letter cannot be sealed for that library.
}

/**
 * Reads a title and the first paragraph from a canonical document. Text that is not that
 * document is kept as a body with no title.
 *
 * `canonical` is the document text. Returns a title and the first paragraph. Text that is not
 * that document is kept as a body with no title. Does not change the page.
 */
function wordsOf(canonical: string): { title: string; body: string } {
  try {
    const parsed: unknown = JSON.parse(canonical);
    if (!parsed || typeof parsed !== "object") {
      return { title: "", body: canonical };
    }

    const record = parsed as { title?: unknown; blocks?: unknown };
    const title = typeof record.title === "string" ? record.title : "";
    let body = "";
    if (Array.isArray(record.blocks)) {
      for (const block of record.blocks) {
        if (block && typeof block === "object" && (block as { kind?: unknown }).kind === "paragraph" && typeof (block as { text?: unknown }).text === "string") {
          body = (block as { text: string }).text;
          break;
        }
      }
    }

    return { title, body };
  } catch {
    return { title: "", body: canonical };
  }
  // Text that is not a document is kept as a body with no title.
}

/**
 * Decrypts a held letter and its later sections, checks each section hash, and shows the text
 * read-only until an edit is chosen. A section that does not match its seal is marked as such.
 *
 * `letter` is the held letter. Returns nothing. Decrypts it and its later sections, checks each
 * section hash, and shows the text read-only until an edit is chosen. A section that does not
 * match its seal is marked as such.
 */
async function openHeld(letter: LetterView): Promise<void> {
  const keys = identityKeys;
  if (!keys) {
    return;
  }

  const envelope = readEnvelope(letter.envelope);
  if (!envelope) {
    say("This scroll cannot be read here.");
    return;
  }

  let plain = "";
  try {
    plain = await decryptEnvelope(envelope, keys);
  } catch {
    say("This scroll cannot be read here.");
    return;
  }

  const words = wordsOf(plain);
  const additions: Array<{ author: string; text: string }> = [];
  for (const section of letter.sections) {
    let text = "";
    if (section.ciphertext.length > 0) {
      try {
        const nested = readEnvelope(JSON.parse(section.ciphertext));
        text = nested ? await decryptEnvelope(nested, keys) : "";
      } catch {
        text = "";
      }
    }

    if (text.length > 0) {
      const hash = await sha256Hex(new TextEncoder().encode(text));
      if (hash !== section.sectionHash) {
        text = "This part does not match what was sealed.";
      }
      // A section that does not match its seal is shown as such, not as the friend's words.
    }

    additions.push({ author: formatPublicId(section.authorPublicId), text });
  }

  const permission: HoldPermission = letter.permission === "append" || letter.permission === "edit" ? letter.permission : "read";
  const mine = barePublicId(letter.ownerPublicId) === keys.publicId;
  deliveryHold = { permission, owner: mine, edited: false, letterId: letter.id };
  sealStep = "delivery";
  tableSealed = false;
  const appending = permission === "append";
  heldScroll = {
    id: letter.id,
    ownerId: letter.ownerPublicId,
    permission,
    originalTitle: words.title,
    originalBody: words.body,
    envelopeJson: JSON.stringify(letter.envelope),
    contentHash: letter.contentHash,
    additions,
    prior: letter.sections,
  };
  titleInput.value = words.title;
  titleInput.readOnly = true;
  paragraphInput.value = appending ? "" : words.body;
  paragraphInput.readOnly = true;
  heldLetter = letter;
  paintHallInk();
  await hall.breakSeal();
  pendingDelivery = null;
  showWriting();
  syncBar();
  notice("The seal is broken.");
  void watchInbox();
}

/**
 * Brings a waiting letter to the table still sealed. While another scroll is on the table, it
 * asks for that scroll to be stored first.
 *
 * `id` is the waiting letter. Returns nothing. Brings it to the table still sealed. While
 * another scroll is on the table, it asks for that scroll to be stored first.
 */
async function openArrival(id: string): Promise<void> {
  if (id.length === 0) {
    return;
  }

  if (arrivalBlocked(hall.hasScroll())) {
    notice(arrivalBlockedNotice());
    return;
  }

  // A delivery waits while another scroll is still on the table.

  ravenArrival.hidden = true;
  await hall.arrive();
  await receiveLetter(id);
  const letters = await listLetters();
  const letter = letters.find((item) => item.id === id);
  if (!letter) {
    return;
  }

  pendingDelivery = letter;
  tableSealed = true;
  sealStep = "delivery";
  hall.placeSealed("letter-" + letter.id);
  syncBar();
}

ravenArrival.addEventListener("click", () => {
  void openArrival(arrivalId);
});

sendBackButton.addEventListener("click", () => {
  const letter = heldLetter;
  const keys = identityKeys;
  if (!letter || !keys) {
    return;
  }

  /**
   * Sends the open letter on to the friend or back to the owner. Added or edited text is sealed
   * in, and a change to earlier rounds is refused.
   *
   * Takes no parameters. Returns nothing. Sends the open letter on to the friend or back to the
   * owner. Added or edited text is sealed in, and a change to earlier rounds is refused.
   */
  void (async () => {
    const mine = barePublicId(letter.ownerPublicId) === keys.publicId;
    const nextHolder = mine ? letter.peerPublicId : letter.ownerPublicId;
    if (barePublicId(nextHolder).length === 0) {
      say("There is no friend to send this to.");
      return;
    }

    const scroll = heldScroll && heldScroll.id === letter.id ? heldScroll : null;
    let ok = false;
    if (!scroll || scroll.permission === "read") {
      ok = await updateLetter(letter.id, { holderPublicId: nextHolder });
    } else if (scroll.permission === "append") {
      const text = paragraphInput.value.trim();
      let addition: LetterSectionView | null = null;
      if (text.length > 0) {
        const readers = await readerKeys(letter, keys);
        if (!readers) {
          say("It could not be sent.");
          return;
        }

        const hash = await sha256Hex(new TextEncoder().encode(text));
        const signature = encodeBase64Url(await signBytes(keys, sectionBytes(keys.publicId, hash)));
        const packed = await encryptFor(text, readers);
        addition = {
          authorPublicId: keys.publicId,
          sectionHash: hash,
          signature,
          ciphertext: JSON.stringify(packed),
        };
      }

      const sections = nextRound(scroll.prior, addition);
      if (!roundsUntouched(scroll.prior, sections)) {
        say("Earlier writing cannot be changed.");
        return;
      }

      // Earlier rounds stay as they were sealed.

      ok = await updateLetter(letter.id, {
        holderPublicId: nextHolder,
        contentHash: scroll.contentHash,
        sections,
      });
    } else {
      const canonical = currentCanonical();
      const readers = await readerKeys(letter, keys);
      if (!canonical || !readers) {
        say("It could not be sent.");
        return;
      }

      const hash = await sha256Hex(new TextEncoder().encode(canonical));
      const packed = await encryptFor(canonical, readers);
      ok = await updateLetter(letter.id, {
        holderPublicId: nextHolder,
        contentHash: hash,
        editorSignature: encodeBase64Url(await signBytes(keys, new TextEncoder().encode(hash))),
        envelope: packed,
      });
    }

    if (ok) {
      notice(mine ? "On its way to your friend." : "It is on its way back.");
      sendBackButton.hidden = true;
      heldScroll = null;
      heldLetter = null;
      deliveryHold = null;
      sealStep = "";
      hall.removeOpen();
      hideWriting();
      syncBar();
      void watchInbox();
    } else {
      fail("It could not be sent.");
    }
  })();
});

sendFlyButton.addEventListener("click", () => {
  playSend().catch(() => {
    fail("The raven did not leave.");
  });
});

try {
  if (sessionStorage.getItem("quoin-sound") === "off") {
    setSoundMuted(true);
  }
} catch {
  // A private window can refuse storage. Sound still starts on the first gesture.
}

paintSoundToggle();
soundToggle.addEventListener("click", () => {
  const off = !soundMuted();
  setSoundMuted(off);
  try {
    sessionStorage.setItem("quoin-sound", off ? "off" : "on");
  } catch {
    // The choice lasts for this page view.
  }

  paintSoundToggle();
  if (!off) {
    resumeAudio();
  }
});

document.addEventListener("pointerdown", () => {
  resumeAudio();
});

document.addEventListener("keydown", () => {
  resumeAudio();
});

const openedProof = proofToken();
if (openedProof) {
  editor.hidden = true;
  gate.hidden = true;
  drafts.hidden = true;
  press.hidden = true;
  reader.hidden = true;
  openProof(openedProof).catch(() => {
    fail("Something went wrong. Try again.");
  });
} else {
  editor.hidden = true;
  gate.hidden = true;
  drafts.hidden = true;
  press.hidden = true;
  reader.hidden = true;
  startDesk().catch(() => {
    fail("Something went wrong. Try again.");
  });
}
