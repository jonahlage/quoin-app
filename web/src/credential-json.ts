// Windows Hello returns PRF output as an ArrayBuffer. JSON.stringify turns that
// into {}, and the server then cannot read the credential at all.

/**
 * Encode bytes as unpadded base64url so they can travel inside JSON.
 *
 * `bytes` is an ArrayBuffer or view from a WebAuthn extension. Returns the
 * unpadded string. Ordinary base64 uses characters that JSON and URLs treat
 * specially. Does not walk nested objects.
 */
function base64UrlBytes(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

/**
 * Walk a WebAuthn extension result and turn every ArrayBuffer into base64url,
 * including buffers nested in arrays and objects.
 *
 * `value` is the extension result, or any nested piece of it. Returns the same
 * shape with buffers replaced by base64url strings. JSON.stringify would
 * otherwise save those buffers as empty objects, and the server could not read
 * the credential. Leaves strings, numbers, booleans, and null as they are.
 * Does not send the credential.
 */
export function encodeExtensions(value: unknown): unknown {
  if (typeof ArrayBuffer !== "undefined" && value instanceof ArrayBuffer) {
    return base64UrlBytes(new Uint8Array(value));
  }

  if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView(value)) {
    const view = value as ArrayBufferView;
    return base64UrlBytes(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
  }

  if (Array.isArray(value)) {
    return value.map((item) => encodeExtensions(item));
  }

  if (value !== null && typeof value === "object") {
    const encoded: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      encoded[key] = encodeExtensions(item);
    }
    return encoded;
  }

  return value;
}
