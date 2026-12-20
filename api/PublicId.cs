using System.Security.Cryptography;
using System.Text;

namespace Quoin;

/// <summary>
/// Public ids for a traveler. The id is 16 Crockford characters, shown in
/// groups of four. The alphabet drops letters that are easy to misread.
/// </summary>
public static class PublicId
{
    /// <summary>Crockford alphabet without i, l, o, or u, so a spoken id is harder to mistype.</summary>
    public const string Alphabet = "0123456789abcdefghjkmnpqrstvwxyz";

    /// <summary>
    /// Derive a stable id from a signing key's SPKI. The first 10 bytes of the
    /// SHA-256 become the Crockford text, so the id follows the key and is short enough to read out.
    /// </summary>
    /// <param name="spki">The encryption public key in SubjectPublicKeyInfo form. The id follows this key, not the signing key.</param>
    /// <returns>16 Crockford characters with no dashes.</returns>
    public static string FromSpki(byte[] spki)
    {
        var digest = SHA256.HashData(spki);
        // 10 bytes is 80 bits, which is exactly 16 Crockford characters.
        return Crockford(digest.AsSpan(0, 10));
    }

    /// <summary>
    /// Insert the dashes used on screen. Throws when <paramref name="bare"/> is
    /// not 16 Crockford characters, which is a caller bug after a check has already passed.
    /// </summary>
    /// <param name="bare">A 16-character id already stored or derived.</param>
    /// <returns>The same id in four groups of four.</returns>
    /// <exception cref="ArgumentException">Thrown when the id is not 16 Crockford characters.</exception>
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
    /// <param name="bare">The 16-character form stored in the database.</param>
    /// <param name="formatted">The dashed form on success, or an empty string on failure.</param>
    /// <returns>True when every character is in <see cref="Alphabet"/> and the length is 16.</returns>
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
    /// <param name="value">A dashed or bare id from a route or a body.</param>
    /// <param name="bare">The lowercase 16-character id on success, or an empty string on failure.</param>
    /// <returns>True when the stripped text is 16 Crockford characters.</returns>
    public static bool TryBare(string value, out string bare)
    {
        bare = "";
        // 16 characters plus three dashes is 19. Anything longer is not an id.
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
    /// <param name="bytes">The bytes to encode. Public ids use the first 10 bytes of a digest.</param>
    /// <returns>Crockford text whose length is the bit count rounded up to a multiple of five, divided by five.</returns>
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

            // Keep only the bits that have not been emitted yet.
            buffer &= (1 << bits) - 1;
        }

        if (bits > 0)
        {
            // Pad the leftover fragment with zero bits so the last character stays in the alphabet.
            sb.Append(Alphabet[(buffer << (5 - bits)) & 31]);
        }

        return sb.ToString();
    }
}
