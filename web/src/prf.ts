// Passkey PRF is a convenience unlock when the authenticator offers it.
// The recovery phrase still opens a backup on any browser.

let lastPrf: Uint8Array | null = null;

type ExtensionReader = {
  getClientExtensionResults?: () => {
    prf?: { results?: { first?: ArrayBuffer } };
  };
};

/**
 * What a passkey ceremony returned when PRF was optional: the credential,
 * whether PRF was asked for, whether the person cancelled, and whether a secret
 * came back.
 */
export type OptionalPrfResult = {
  credential: Credential | null;
  usedPrf: boolean;
  cancelled: boolean;
  prfSecret: boolean;
};

/**
 * Add a PRF evaluation to these WebAuthn options, updating the object in place.
 *
 * `options` is the create or get options object. Returns the same object. The
 * salt is fixed, so the same authenticator keeps producing the same secret.
 * Mutates `options.extensions`. Does not start a ceremony.
 */
export function withPrf<T>(options: T): T {
  const salt = new Uint8Array(32);
  new TextEncoder().encodeInto("quoin-prf-salt-v1", salt);
  const bag = options as { extensions?: Record<string, unknown> };
  bag.extensions = { ...(bag.extensions ?? {}), prf: { eval: { first: salt } } };
  return options;
}

/**
 * Read the PRF secret off a credential.
 *
 * `credential` is the WebAuthn result. Returns the first PRF output as bytes,
 * or null when the authenticator did not return one. Missing or empty output
 * means this authenticator did not return a secret. Does not remember it.
 */
export function prfSecretFrom(credential: Credential): Uint8Array | null {
  const reader = (credential as ExtensionReader).getClientExtensionResults;
  if (typeof reader !== "function") {
    return null;
  }

  const first = reader.call(credential).prf?.results?.first;
  if (!first || first.byteLength === 0) {
    return null;
  }

  return new Uint8Array(first);
}

/**
 * Keep the PRF secret from this credential when one came back, so a later
 * unlock on this page can use it.
 *
 * `credential` is the WebAuthn result. Returns nothing. Writes lastPrf only
 * when a secret is present. A missing secret leaves the previous one in place.
 */
export function rememberPrf(credential: Credential): void {
  const secret = prfSecretFrom(credential);
  if (secret) {
    lastPrf = secret;
  }
}

/**
 * Whether to run the sign-in a second time without PRF.
 *
 * `usedPrf` is whether the first attempt asked for PRF, and `prfSecret` is
 * whether a secret came back. Returns true only after a prompt that finished
 * and returned no secret. A throw, an abort, or a cancel is left alone by the
 * caller, which does not reach this check. Does not start a ceremony.
 */
export function retrySignInWithoutPrf(usedPrf: boolean, prfSecret: boolean): boolean {
  return usedPrf && !prfSecret;
}

/**
 * Run a passkey attempt, asking for PRF when that was requested.
 *
 * `options` is the WebAuthn options, `usePrf` is whether to ask for PRF, and
 * `attempt` runs the ceremony. Returns the credential, whether PRF was used,
 * whether the person cancelled, and whether a secret came back. A cancel is
 * reported on the result, and a secret that comes back is remembered. Any
 * other failure is thrown. Does not retry without PRF; the caller decides that.
 */
export async function callWithOptionalPrf<T extends object>(
  options: T,
  usePrf: boolean,
  attempt: (options: T) => Promise<Credential | null>,
): Promise<OptionalPrfResult> {
  if (!usePrf) {
    return finish(options, false, attempt);
  }

  let prfOptions: T;
  try {
    prfOptions = structuredClone(options);
  } catch {
    // Some option objects cannot be cloned. Adding PRF in place is then the
    // only way to ask, and the original object is what the ceremony sees.
    prfOptions = options;
  }
  withPrf(prfOptions);
  try {
    const credential = await attempt(prfOptions);
    if (!credential) {
      return { credential: null, usedPrf: true, cancelled: true, prfSecret: false };
    }

    const secret = prfSecretFrom(credential);
    if (secret) {
      lastPrf = secret;
    }

    return { credential, usedPrf: true, cancelled: false, prfSecret: secret !== null };
  } catch (error) {
    if (isCancel(error)) {
      return { credential: null, usedPrf: true, cancelled: true, prfSecret: false };
    }

    throw error;
  }
}

/**
 * Run the attempt with the options as given.
 *
 * `options` is the WebAuthn options, `usedPrf` is recorded on the result, and
 * `attempt` runs the ceremony. Returns the credential with cancelled false
 * unless the person dismissed the prompt. A cancel becomes a result with no
 * credential, and other failures still throw. Does not read a PRF secret.
 */
async function finish<T extends object>(
  options: T,
  usedPrf: boolean,
  attempt: (options: T) => Promise<Credential | null>,
): Promise<OptionalPrfResult> {
  try {
    const credential = await attempt(options);
    return { credential, usedPrf, cancelled: false, prfSecret: false };
  } catch (error) {
    if (isCancel(error)) {
      return { credential: null, usedPrf, cancelled: true, prfSecret: false };
    }

    throw error;
  }
}

/**
 * True when the error is the browser's NotAllowedError, which is the person
 * dismissing the passkey prompt.
 *
 * `error` is whatever the ceremony threw. Returns true only for that DOMException.
 * Does not treat other failures as a cancel.
 */
function isCancel(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotAllowedError";
}

/**
 * The PRF secret remembered from the last ceremony on this page.
 *
 * Takes no parameters. Returns the bytes, or null when none was returned.
 * Does not clear the remembered secret.
 */
export function currentPrf(): Uint8Array | null {
  return lastPrf;
}
