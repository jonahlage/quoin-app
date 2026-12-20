import assert from "node:assert/strict";
import { test } from "node:test";
import { callWithOptionalPrf, retrySignInWithoutPrf, withPrf } from "../src/prf.ts";

/**
 * A fake credential that returns a PRF secret when one is given, or an empty extension result otherwise.
 */
function credential(id: string, secret?: ArrayBuffer): Credential {
  return {
    id,
    /**
     * Return a PRF secret when this fake credential was given one.
     *
     * Takes no parameters. Returns `{ prf: { results: { first } } }` when
     * a secret was supplied, or an empty extension result otherwise.
     * Does not prompt or change the credential.
     */
    getClientExtensionResults: () => (secret ? { prf: { results: { first: secret } } } : {}),
  } as Credential;
}

/**
 * Rejecting the PRF extension fails once and does not ask for a second prompt.
 */
test("rejecting the PRF extension does not ask for another prompt", async () => {
  let calls = 0;
  await assert.rejects(
    () => callWithOptionalPrf({ challenge: "abc" }, true, async () => {
      calls += 1;
      throw new DOMException("PRF is not supported.", "NotSupportedError");
    }),
    (error: unknown) => error instanceof DOMException && error.name === "NotSupportedError",
  );
  assert.equal(calls, 1);
});

/**
 * Aborting the ceremony fails once and does not ask again.
 */
test("aborting the ceremony does not ask again", async () => {
  let calls = 0;
  await assert.rejects(
    () => callWithOptionalPrf({ challenge: "abc" }, true, async () => {
      calls += 1;
      throw new DOMException("The operation was aborted.", "AbortError");
    }),
    (error: unknown) => error instanceof DOMException && error.name === "AbortError",
  );
  assert.equal(calls, 1);
});

/**
 * Cancelling the prompt is one call, marked cancelled, with no credential and no PRF secret.
 */
test("cancelling the prompt does not ask again", async () => {
  let calls = 0;
  const result = await callWithOptionalPrf({ challenge: "abc" }, true, async () => {
    calls += 1;
    throw new DOMException("The user dismissed the prompt.", "NotAllowedError");
  });
  assert.equal(calls, 1);
  assert.equal(result.cancelled, true);
  assert.equal(result.credential, null);
  assert.equal(result.prfSecret, false);
});

/**
 * A finished ceremony is one prompt even when the authenticator returns no PRF secret.
 */
test("a finished ceremony is one prompt even when the PRF secret is missing", async () => {
  let calls = 0;
  const result = await callWithOptionalPrf({ challenge: "abc" }, true, async () => {
    calls += 1;
    return credential("ok");
  });
  assert.equal(calls, 1);
  assert.equal(result.cancelled, false);
  assert.equal(result.prfSecret, false);
  assert.equal(result.credential && "id" in result.credential ? result.credential.id : "", "ok");
});

/**
 * A ceremony that returns the PRF secret is still one prompt, and the result records that PRF was used.
 */
test("a ceremony that returns the PRF secret is one prompt", async () => {
  const secret = new Uint8Array(32);
  secret[0] = 7;
  let calls = 0;
  const result = await callWithOptionalPrf({ challenge: "abc" }, true, async () => {
    calls += 1;
    return credential("ok", secret.buffer);
  });
  assert.equal(calls, 1);
  assert.equal(result.prfSecret, true);
  assert.equal(result.usedPrf, true);
});

/**
 * A second sign-in prompt is allowed only when the first ceremony asked for PRF and returned no secret.
 */
test("a second sign-in prompt is only allowed when the first ceremony returned no PRF secret", () => {
  assert.equal(retrySignInWithoutPrf(true, false), true);
  assert.equal(retrySignInWithoutPrf(true, true), false);
  assert.equal(retrySignInWithoutPrf(false, false), false);
});

/**
 * withPrf adds a 32-byte eval salt and leaves the original challenge and other extensions alone.
 */
test("withPrf adds an eval salt and leaves the original challenge", () => {
  const options = { challenge: "abc", extensions: { credProps: true } };
  withPrf(options);
  const extensions = options.extensions as { credProps?: boolean; prf?: { eval?: { first?: Uint8Array } } };
  assert.equal(extensions.credProps, true);
  assert.equal(options.challenge, "abc");
  assert.equal(extensions.prf?.eval?.first?.byteLength, 32);
});
