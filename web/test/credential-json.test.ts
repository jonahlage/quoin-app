import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeExtensions } from "../src/credential-json.ts";

test("a PRF ArrayBuffer is base64url, not an empty object", () => {
  const secret = new Uint8Array([1, 2, 3]).buffer;
  const encoded = encodeExtensions({
    prf: { results: { first: secret } },
  }) as { prf: { results: { first: string } } };
  assert.equal(encoded.prf.results.first, "AQID");
  assert.equal(JSON.stringify(encoded).includes("\"first\":{}"), false);
});

test("plain extension flags are left as they are", () => {
  assert.deepEqual(encodeExtensions({ credProps: { rk: true } }), { credProps: { rk: true } });
});
