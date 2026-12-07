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
    public static string Base64Url(byte[] bytes)
    {
        return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    /// <summary>
    /// Decode base64url that must be exactly <paramref name="exactLength"/> bytes
    /// and must already be in canonical form. Padding, extra characters, and a
    /// different encoding of the same bytes are rejected.
    /// </summary>
    public static bool TryBase64Url(string value, int exactLength, out byte[] bytes)
    {
        bytes = [];
        if (!TryDecode(value, out var decoded) || decoded.Length != exactLength)
        {
            return false;
        }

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
    public static bool TryBase64UrlRange(string value, int minLength, int maxLength, out byte[] bytes)
    {
        bytes = [];
        if (!TryDecode(value, out var decoded) || decoded.Length < minLength || decoded.Length > maxLength)
        {
            return false;
        }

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
    private static bool TryDecode(string value, out byte[] bytes)
    {
        bytes = [];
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
                return false;
            }
        }

        try
        {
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
            return false;
        }
    }
}
