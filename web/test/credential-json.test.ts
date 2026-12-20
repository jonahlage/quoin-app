import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeExtensions } from "../src/credential-json.ts";

/**
 * A PRF ArrayBuffer is encoded as base64url, so JSON does not turn it into an empty object.
 */
test("a PRF ArrayBuffer is base64url, not an empty object", () => {
  const secret = new Uint8Array([1, 2, 3]).buffer;
  const encoded = encodeExtensions({
    prf: { results: { first: secret } },
  }) as { prf: { results: { first: string } } };
  // Bytes 1,2,3 are AQID in base64url. An empty object would mean the buffer was lost.
  assert.equal(encoded.prf.results.first, "AQID");
  assert.equal(JSON.stringify(encoded).includes("\"first\":{}"), false);
});

/**
 * Boolean extension flags pass through unchanged.
 */
test("plain extension flags are left as they are", () => {
  assert.deepEqual(encodeExtensions({ credProps: { rk: true } }), { credProps: { rk: true } });
});
