namespace Quoin;

/// <summary>
/// Base64url for values the client sends. Encoding is unpadded, and a decode
/// only succeeds when the text is the canonical encoding of those exact bytes.
/// </summary>
public static class BytesCodec
{
    /// <summary>
    /// Encode bytes as unpadded base64url so two encodings of the same key compare equal.
    /// </summary>
    /// <param name="bytes">The raw bytes to encode. The caller owns the array; this method does not copy it.</param>
    /// <returns>Unpadded base64url using <c>-</c> and <c>_</c> in place of <c>+</c> and <c>/</c>.</returns>
    public static string Base64Url(byte[] bytes)
    {
        // Standard base64 uses + and /, which are not safe in URLs. Padding is dropped so the text has one spelling.
        return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    /// <summary>
    /// Decode base64url that must be exactly <paramref name="exactLength"/> bytes
    /// and must already be in canonical form. Padding, extra characters, and a
    /// different encoding of the same bytes are rejected.
    /// </summary>
    /// <param name="value">The candidate text from the client.</param>
    /// <param name="exactLength">The only byte length this call will accept.</param>
    /// <param name="bytes">The decoded bytes on success, or an empty array on failure.</param>
    /// <returns>True only when the text decodes to exactly <paramref name="exactLength"/> bytes and re-encodes to the same text.</returns>
    public static bool TryBase64Url(string value, int exactLength, out byte[] bytes)
    {
        bytes = [];
        if (!TryDecode(value, out var decoded) || decoded.Length != exactLength)
        {
            return false;
        }

        // Re-encode and compare so a padded or non-canonical spelling of the same bytes is refused.
        if (!string.Equals(value, Base64Url(decoded), StringComparison.Ordinal))
        {
            return false;
        }

        bytes = decoded;
        return true;
    }

    /// <summary>
    /// Decode canonical base64url whose byte length falls between the two bounds.
    /// Ciphertext uses this because the tag makes the length vary.
    /// </summary>
    /// <param name="value">The candidate text from the client.</param>
    /// <param name="minLength">The shortest accepted byte length, inclusive.</param>
    /// <param name="maxLength">The longest accepted byte length, inclusive.</param>
    /// <param name="bytes">The decoded bytes on success, or an empty array on failure.</param>
    /// <returns>True only when the decoded length is in range and the text is the canonical encoding of those bytes.</returns>
    public static bool TryBase64UrlRange(string value, int minLength, int maxLength, out byte[] bytes)
    {
        bytes = [];
        if (!TryDecode(value, out var decoded) || decoded.Length < minLength || decoded.Length > maxLength)
        {
            return false;
        }

        // Same canonical check as the exact-length path: the stored text must be the one encoding of these bytes.
        if (!string.Equals(value, Base64Url(decoded), StringComparison.Ordinal))
        {
            return false;
        }

        bytes = decoded;
        return true;
    }

    /// <summary>
    /// Decode one base64url string. Empty input and anything over 100_000 characters
    /// are refused before the parser runs, and characters outside the url alphabet fail closed.
    /// </summary>
    /// <param name="value">The candidate text.</param>
    /// <param name="bytes">The decoded bytes on success, or an empty array on failure.</param>
    /// <returns>True when the text is in the url alphabet and the padded form parses.</returns>
    private static bool TryDecode(string value, out byte[] bytes)
    {
        bytes = [];
        // Cap the input before the alphabet scan so a huge body cannot spend time in the decoder.
        if (value.Length == 0 || value.Length > 100_000)
        {
            return false;
        }

        foreach (var c in value)
        {
            var ok = c is >= 'A' and <= 'Z'
                or >= 'a' and <= 'z'
                or >= '0' and <= '9'
                or '-' or '_';
            if (!ok)
            {
                // Padding, whitespace, and the standard + / alphabet all fail here.
                return false;
            }
        }

        try
        {
            // Convert.FromBase64String needs the standard alphabet and padding, so restore both for the parse only.
            var padded = value.Replace('-', '+').Replace('_', '/');
            padded += (padded.Length % 4) switch
            {
                2 => "==",
                3 => "=",
                _ => ""
            };
            bytes = Convert.FromBase64String(padded);
            return true;
        }
        catch (FormatException)
        {
            // A length that is not a valid base64 group still fails closed.
            return false;
        }
    }
}
