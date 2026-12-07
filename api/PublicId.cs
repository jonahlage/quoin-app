using System.Security.Cryptography;
using System.Text;

namespace Quoin;

/// <summary>
/// Public ids for a traveler. The id is 16 Crockford characters, shown in
/// groups of four. The alphabet drops letters that are easy to misread.
/// </summary>
public static class PublicId
{
    public const string Alphabet = "0123456789abcdefghjkmnpqrstvwxyz";

    /// <summary>
    /// Derive a stable id from a signing key's SPKI. The first 10 bytes of the
    /// SHA-256 become the Crockford text, so the id follows the key and is short enough to read out.
    /// </summary>
    public static string FromSpki(byte[] spki)
    {
        var digest = SHA256.HashData(spki);
        return Crockford(digest.AsSpan(0, 10));
    }

    /// <summary>
    /// Insert the dashes used on screen. Throws when <paramref name="bare"/> is
    /// not 16 Crockford characters, which is a caller bug after a check has already passed.
    /// </summary>
    public static string Format(string bare)
    {
        if (!TryFormat(bare, out var formatted))
        {
            throw new ArgumentException("Public id must be 16 Crockford characters.", nameof(bare));
        }

        return formatted;
    }

    /// <summary>
    /// Validate a bare id and return it with dashes between each group of four.
    /// </summary>
    public static bool TryFormat(string bare, out string formatted)
    {
        formatted = "";
        if (bare.Length != 16)
        {
            return false;
        }

        foreach (var c in bare)
        {
            if (Alphabet.IndexOf(c) < 0)
            {
                return false;
            }
        }

        formatted = bare.Substring(0, 4) + "-" + bare.Substring(4, 4) + "-" + bare.Substring(8, 4) + "-" + bare.Substring(12, 4);
        return true;
    }

    /// <summary>
    /// Accept a dashed or bare id, ignore case and dashes, and return the 16
    /// character form stored and compared in the database.
    /// </summary>
    public static bool TryBare(string value, out string bare)
    {
        bare = "";
        if (string.IsNullOrEmpty(value) || value.Length > 19)
        {
            return false;
        }

        var stripped = value.Replace("-", "", StringComparison.Ordinal).ToLowerInvariant();
        if (stripped.Length != 16)
        {
            return false;
        }

        foreach (var c in stripped)
        {
            if (Alphabet.IndexOf(c) < 0)
            {
                return false;
            }
        }

        bare = stripped;
        return true;
    }

    /// <summary>
    /// Encode bytes in the Crockford alphabet, five bits at a time. A leftover
    /// fragment is padded with zero bits so the last character is still in the alphabet.
    /// </summary>
    public static string Crockford(ReadOnlySpan<byte> bytes)
    {
        var sb = new StringBuilder(bytes.Length * 8 / 5 + 1);
        var buffer = 0;
        var bits = 0;
        foreach (var b in bytes)
        {
            buffer = (buffer << 8) | b;
            bits += 8;
            while (bits >= 5)
            {
                bits -= 5;
                sb.Append(Alphabet[(buffer >> bits) & 31]);
            }

            buffer &= (1 << bits) - 1;
        }

        if (bits > 0)
        {
            sb.Append(Alphabet[(buffer << (5 - bits)) & 31]);
        }

        return sb.ToString();
    }
}
