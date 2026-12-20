// How a returned or held scroll is drawn. The original writing stays put.
// Each added section is named, then the holder's new words follow.

/**
 * Words someone added to a letter, and the name they should be shown under.
 */
export type AttributedSection = {
  author: string;
  text: string;
};

/**
 * The line shown while the raven is carrying a scroll away.
 *
 * `name` is the scroll title. Returns the notice. A blank title is called
 * untitled. Does not send the scroll.
 */
export function deliveryNotice(name: string): string {
  const shown = name.trim().length > 0 ? name.trim() : "untitled";
  return "The raven is delivering your " + shown + " scroll.";
}

/**
 * The shelf caption for a scroll that is not in the owner's hands.
 *
 * `inFlight` is whether the raven still has it, `heldByOwner` is whether this
 * library holds it, and `holderName` is the friend's name. Returns a blank
 * caption for the owner's own scroll. One in flight is with the raven, and
 * otherwise the caption names the holder. Does not change the shelf.
 */
export function holderShelfLabel(inFlight: boolean, heldByOwner: boolean, holderName: string): string {
  if (heldByOwner) {
    return "";
  }

  if (inFlight) {
    return "With the raven";
  }

  const name = holderName.trim();
  return "With " + (name.length > 0 ? name : "a friend");
}

/**
 * One sealed addition to a letter: who wrote it, the hash they signed, the
 * signature, and the ciphertext.
 */
export type SealedSection = {
  authorPublicId: string;
  sectionHash: string;
  signature: string;
  ciphertext: string;
};

/**
 * The sealed sections for a new round.
 *
 * `prior` is the sections already stored and `addition` is the new sealed
 * section, or null when nothing was added. Returns a new list. Earlier
 * sections are copied, so a later edit cannot change the round already stored,
 * and an addition is appended when the holder wrote one. Does not post the
 * round.
 */
export function nextRound(prior: SealedSection[], addition: SealedSection | null): SealedSection[] {
  const kept = prior.map((section) => ({ ...section }));
  if (addition) {
    kept.push({ ...addition });
  }

  return kept;
}

/**
 * True when every prior section is still present, unchanged, at the start of
 * what was posted.
 *
 * `prior` is the stored history and `posted` is the list that came back.
 * Returns false when the posted list is shorter, or any rewritten field means
 * the history was changed. Extra sections after the prior ones are allowed.
 * Does not post anything.
 */
export function roundsUntouched(prior: SealedSection[], posted: SealedSection[]): boolean {
  if (posted.length < prior.length) {
    return false;
  }

  for (let index = 0; index < prior.length; index += 1) {
    const left = prior[index];
    const right = posted[index];
    if (
      left.authorPublicId !== right.authorPublicId
      || left.sectionHash !== right.sectionHash
      || left.signature !== right.signature
      || left.ciphertext !== right.ciphertext
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Lay out the letter a person reads: the original writing, then each addition
 * under its author, then a draft under its own heading when one is in progress.
 *
 * `original` is the sealed writing, `additions` is each named addition, and
 * `draft` is the in-progress words, or null when none is open. Returns the
 * composed body and the index where the draft begins, so the editor can keep
 * it apart from the sealed text. When there is no draft, draftStart is the end
 * of the body. Does not draw the page.
 */
export function composeLetter(
  original: string,
  additions: AttributedSection[],
  draft: string | null,
): { body: string; draftStart: number } {
  let body = original;
  for (const addition of additions) {
    body += "\n\n— " + addition.author + " —\n" + addition.text;
  }

  if (draft === null) {
    return { body, draftStart: body.length };
  }

  body += "\n\n— new —\n";
  const draftStart = body.length;
  body += draft;
  return { body, draftStart };
}
