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
 * The line shown while the raven is carrying a scroll away. A blank title is
 * called untitled.
 */
export function deliveryNotice(name: string): string {
  const shown = name.trim().length > 0 ? name.trim() : "untitled";
  return "The raven is delivering your " + shown + " scroll.";
}

/**
 * The shelf caption for a scroll that is not in the owner's hands. The owner's
 * own scroll gets a blank caption. One in flight is with the raven, and
 * otherwise the caption names the holder.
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
 * The sealed sections for a new round. Earlier sections are copied, so a later
 * edit cannot change the round already stored, and an addition is appended when
 * the holder wrote one.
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
 * what was posted. A shorter list, or any rewritten field, means the history was
 * changed.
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
 * The returned index is where the draft begins, so the editor can keep it apart
 * from the sealed text.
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
