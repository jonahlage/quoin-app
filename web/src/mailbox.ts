// Friends, the recovery backup, and scrolls in flight. The server stores
// ciphertext for the first two. A letter names who holds it, and only that
// person can change it or send it on.

import { signBytes, type IdentityKeys } from "./vault";

/**
 * How the holder of a letter may change it: read it, append to it, or edit it.
 */
export type PermissionName = "read" | "append" | "edit";

/**
 * One sealed section of a letter as the server returned it: author, hash,
 * signature, and ciphertext.
 */
export type LetterSectionView = {
  authorPublicId: string;
  sectionHash: string;
  signature: string;
  ciphertext: string;
};

/**
 * A letter in the mailbox: who owns it, who holds it, the permission, whether it
 * is still in flight, and the sealed envelope and sections.
 */
export type LetterView = {
  id: string;
  ownerPublicId: string;
  holderPublicId: string;
  permission: string;
  contentHash: string;
  inFlight: boolean;
  peerPublicId: string;
  envelope: unknown;
  sections: LetterSectionView[];
};

/**
 * Send JSON to the cabin API on this origin, including the header the server
 * expects from the page.
 *
 * `path` is the API path, `method` is the HTTP method, and `body` is the JSON
 * text when the call has one. Returns the fetch Response. Sends cookies for
 * this origin and the X-Quoin-Request header. Does not parse the body.
 */
async function send(path: string, method: string, body?: string): Promise<Response> {
  return fetch(path, {
    method,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Quoin-Request": "1",
    },
    body,
  });
}

/**
 * Store a ciphertext blob and report whether the server accepted it.
 *
 * `path` is the API path and `ciphertext` is the sealed blob. Returns true when
 * the response is ok. The server keeps the ciphertext and does not see the
 * plaintext. Does not encrypt.
 */
export async function putCipherBlob(path: string, ciphertext: string): Promise<boolean> {
  const response = await send(path, "PUT", JSON.stringify({ ciphertext }));
  return response.ok;
}

/**
 * Read a ciphertext blob.
 *
 * `path` is the API path. Returns the ciphertext string, or null when the
 * request failed or the body is not a ciphertext string. Does not decrypt.
 */
export async function getCipherBlob(path: string): Promise<string | null> {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { Accept: "application/json", "X-Quoin-Request": "1" },
  });
  if (!response.ok) {
    return null;
  }

  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || typeof (body as { ciphertext?: unknown }).ciphertext !== "string") {
    return null;
  }

  return (body as { ciphertext: string }).ciphertext;
}

/**
 * The bytes signed when a letter is sent: the permission, a newline, and the
 * content hash, so the grant is tied to this writing.
 *
 * `mode` is read, append, or edit, and `contentHash` is the hex digest of the
 * writing. Returns the UTF-8 bytes to sign. Does not sign.
 */
export function permissionBytes(mode: PermissionName, contentHash: string): Uint8Array {
  return new TextEncoder().encode(mode + "\n" + contentHash);
}

/**
 * Send a letter to a public id.
 *
 * `keys` is this device's identity, `toPublicId` is the recipient, `mode` is
 * the permission, `contentHash` is the writing's digest, and `envelopeJson` is
 * the sealed envelope as JSON text. Returns the new letter id, or null when
 * the server refused or the body named no id. The permission is signed over
 * the content hash, and the envelope is posted with that signature. Does not
 * encrypt the writing.
 */
export async function sendLetter(
  keys: IdentityKeys,
  toPublicId: string,
  mode: PermissionName,
  contentHash: string,
  envelopeJson: string,
): Promise<string | null> {
  // Sign the grant together with the hash so a later holder cannot swap the
  // writing and keep the same permission signature.
  const signature = await signBytes(keys, permissionBytes(mode, contentHash));
  const response = await send("/letters", "POST", JSON.stringify({
    toPublicId,
    permission: mode,
    contentHash,
    signature: base64Url(signature),
    envelope: JSON.parse(envelopeJson) as unknown,
  }));
  if (!response.ok) {
    return null;
  }

  const payload: unknown = await response.json();
  if (!payload || typeof payload !== "object" || typeof (payload as { id?: unknown }).id !== "string") {
    return null;
  }

  return (payload as { id: string }).id;
}

/**
 * The bytes an author signs for one section: their public id, a newline, and
 * the section hash.
 *
 * `authorPublicId` is the writer's public id and `sectionHash` is the digest of
 * that section. Returns the UTF-8 bytes to sign. Does not sign.
 */
export function sectionBytes(authorPublicId: string, sectionHash: string): Uint8Array {
  return new TextEncoder().encode(authorPublicId + "\n" + sectionHash);
}

/**
 * Post a change to a letter and report whether the server accepted it.
 *
 * `id` is the letter id and `body` is the JSON payload. Returns true when the
 * response is ok. Only the person who currently holds the letter can change it
 * or send it on; the server enforces that. Does not sign the body.
 */
export async function updateLetter(id: string, body: unknown): Promise<boolean> {
  const response = await send("/letters/" + id, "POST", JSON.stringify(body));
  return response.ok;
}

/**
 * List the letters this cabin can see, filling safe defaults where a field is
 * missing.
 *
 * Takes no parameters. Returns the letter views. A failed response yields an
 * empty list, and a row without an id is skipped. A section missing author,
 * hash, or signature is skipped. Does not decrypt envelopes.
 */
export async function listLetters(): Promise<LetterView[]> {
  const response = await fetch("/letters", {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    return [];
  }

  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !Array.isArray((body as { letters?: unknown }).letters)) {
    return [];
  }

  const letters: LetterView[] = [];
  for (const item of (body as { letters: unknown[] }).letters) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string") {
      continue;
    }

    const sections: LetterSectionView[] = [];
    if (Array.isArray(row.sections)) {
      for (const section of row.sections) {
        if (!section || typeof section !== "object") {
          continue;
        }

        const part = section as Record<string, unknown>;
        if (typeof part.authorPublicId !== "string" || typeof part.sectionHash !== "string" || typeof part.signature !== "string") {
          continue;
        }

        sections.push({
          authorPublicId: part.authorPublicId,
          sectionHash: part.sectionHash,
          signature: part.signature,
          ciphertext: typeof part.ciphertext === "string" ? part.ciphertext : "",
        });
      }
    }

    letters.push({
      id: row.id,
      ownerPublicId: typeof row.ownerPublicId === "string" ? row.ownerPublicId : "",
      holderPublicId: typeof row.holderPublicId === "string" ? row.holderPublicId : "",
      permission: typeof row.permission === "string" ? row.permission : "read",
      contentHash: typeof row.contentHash === "string" ? row.contentHash : "",
      inFlight: row.inFlight === true,
      peerPublicId: typeof row.peerPublicId === "string" ? row.peerPublicId : "",
      envelope: row.envelope,
      sections,
    });
  }

  return letters;
}

/**
 * Tell the server this letter has arrived, so it leaves flight and rests with
 * this holder.
 *
 * `id` is the letter id. Returns nothing. Posts an empty JSON object. Does not
 * open the letter.
 */
export async function receiveLetter(id: string): Promise<void> {
  await send("/letters/" + id + "/receive", "POST", "{}");
}

/**
 * Encode signature bytes as unpadded base64url so they can sit in a JSON body.
 *
 * `bytes` is the raw signature. Returns the unpadded string. Does not sign.
 */
function base64Url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }

  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
