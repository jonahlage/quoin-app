using System.Globalization;
using System.Text;
using System.Text.Json;

namespace Quoin;

/// <summary>
/// Opaque AES-GCM payloads. The server checks the shape and stores the canonical
/// JSON. It does not decrypt, and a plaintext scroll is not this shape.
/// </summary>
public static class CipherEnvelope
{
    /// <summary>Largest envelope JSON the routes will read, in UTF-8 bytes.</summary>
    public const int MaxBytes = 96 * 1024;

    private const int IvBytes = 12;
    private const int MinCipherBytes = 16;
    private const int MaxCipherBytes = (64 * 1024) + 16;
    private const int SpkiBytes = 91;

    /// <summary>
    /// Accept a draft envelope: version 1, a 12-byte iv, ciphertext, and one to
    /// eight wraps. The canonical JSON is what gets stored, so key order cannot change the row.
    /// </summary>
    /// <param name="json">The posted body.</param>
    /// <param name="canonical">The stored form on success, or an empty string on failure.</param>
    /// <returns>True when every field is the expected shape and the canonical text fits in <see cref="MaxBytes"/>.</returns>
    public static bool TryDraft(string json, out string canonical)
    {
        canonical = "";
        if (!TryRoot(json, out var root))
        {
            return false;
        }

        if (!HasExactKeys(root, "ciphertext", "iv", "v", "wraps"))
        {
            return false;
        }

        if (!TryVersion(root) || !TryIv(root, out var iv) || !TryCipher(root, out var ciphertext))
        {
            return false;
        }

        if (!root.TryGetProperty("wraps", out var wraps) || wraps.ValueKind != JsonValueKind.Array)
        {
            return false;
        }

        var count = 0;
        var written = new List<string>();
        foreach (var wrap in wraps.EnumerateArray())
        {
            count++;
            // Eight wraps is the cap. A ninth, or a wrap that fails its own shape check, refuses the whole draft.
            if (count > 8 || !TryWrap(wrap, out var wrapJson))
            {
                return false;
            }

            written.Add(wrapJson);
        }

        if (count < 1)
        {
            // A draft with no wrap cannot be opened by anyone, including the owner.
            return false;
        }

        canonical = WriteDraft(ciphertext, iv, written);
        return Encoding.UTF8.GetByteCount(canonical) <= MaxBytes;
    }

    /// <summary>
    /// Accept a sealed-link envelope. It has ciphertext, iv, and version, and no wraps.
    /// The link key travels in the URL fragment, which this object does not carry.
    /// </summary>
    /// <param name="json">The envelope JSON.</param>
    /// <param name="canonical">The stored form on success, or an empty string on failure.</param>
    /// <returns>True when the object is a version-1 link envelope.</returns>
    public static bool TryLink(string json, out string canonical)
    {
        canonical = "";
        if (!TryRoot(json, out var root) || !HasExactKeys(root, "ciphertext", "iv", "v"))
        {
            return false;
        }

        if (!TryVersion(root) || !TryIv(root, out var iv) || !TryCipher(root, out var ciphertext))
        {
            return false;
        }

        canonical = WriteLink(ciphertext, iv);
        return true;
    }

    /// <summary>
    /// Accept a mark whose only field is an envelope in the sealed-link shape.
    /// The stored canonical form is that inner envelope, not the wrapper.
    /// </summary>
    /// <param name="json">The posted mark body.</param>
    /// <param name="canonical">The inner link envelope on success, or an empty string on failure.</param>
    /// <returns>True when the body is exactly one envelope object in the link shape.</returns>
    public static bool TryMark(string json, out string canonical)
    {
        canonical = "";
        if (!TryRoot(json, out var root) || !HasExactKeys(root, "envelope"))
        {
            return false;
        }

        if (!root.TryGetProperty("envelope", out var envelope) || envelope.ValueKind != JsonValueKind.Object)
        {
            return false;
        }

        if (!TryLink(envelope.GetRawText(), out var link))
        {
            return false;
        }

        canonical = link;
        return true;
    }

    /// <summary>
    /// Parse one JSON object under the size cap. Comments are refused so they cannot hide bytes the hash would miss.
    /// </summary>
    /// <param name="json">The candidate JSON.</param>
    /// <param name="root">A clone of the root object on success.</param>
    /// <returns>True when the text is one JSON object no larger than <see cref="MaxBytes"/>.</returns>
    private static bool TryRoot(string json, out JsonElement root)
    {
        root = default;
        if (string.IsNullOrWhiteSpace(json) || Encoding.UTF8.GetByteCount(json) > MaxBytes)
        {
            return false;
        }

        try
        {
            using var document = JsonDocument.Parse(json, new JsonDocumentOptions
            {
                CommentHandling = JsonCommentHandling.Disallow,
                MaxDepth = 8
            });
            if (document.RootElement.ValueKind != JsonValueKind.Object)
            {
                return false;
            }

            // Clone so the element stays valid after the document is disposed.
            root = document.RootElement.Clone();
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    /// <summary>
    /// Accept one wrap object from the client. A wrap binds the content key to a single public id.
    /// </summary>
    /// <param name="json">The wrap JSON.</param>
    /// <param name="canonical">The stored wrap on success, or an empty string on failure.</param>
    /// <returns>True when the wrap has the four expected fields in canonical form.</returns>
    public static bool TryWrap(string json, out string canonical)
    {
        canonical = "";
        if (!TryRoot(json, out var root))
        {
            return false;
        }

        return TryWrap(root, out canonical);
    }

    /// <summary>
    /// Check a wrap's ciphertext, iv, ephemeral public key, and bare public id.
    /// The id is stored without dashes, and a dashed id is rejected so the two spellings cannot both be stored.
    /// </summary>
    /// <param name="wrap">One wrap element from a draft or a seal body.</param>
    /// <param name="canonical">The stored wrap on success, or an empty string on failure.</param>
    /// <returns>True when every field is the expected shape.</returns>
    private static bool TryWrap(JsonElement wrap, out string canonical)
    {
        canonical = "";
        if (wrap.ValueKind != JsonValueKind.Object || !HasExactKeys(wrap, "ciphertext", "epk", "iv", "publicId"))
        {
            return false;
        }

        if (!TryCipher(wrap, out var ciphertext) || !TryIv(wrap, out var iv))
        {
            return false;
        }

        if (!wrap.TryGetProperty("epk", out var epkElement)
            || epkElement.ValueKind != JsonValueKind.String
            || !BytesCodec.TryBase64Url(epkElement.GetString() ?? "", SpkiBytes, out _))
        {
            // The ephemeral key must be a 91-byte P-256 SPKI in canonical base64url. The server does not import it.
            return false;
        }

        if (!wrap.TryGetProperty("publicId", out var idElement)
            || idElement.ValueKind != JsonValueKind.String
            || !PublicId.TryBare(idElement.GetString() ?? "", out var publicId)
            || publicId.Length != 16
            || (idElement.GetString() ?? "").Contains('-', StringComparison.Ordinal))
        {
            // Dashes are for the screen. Storing both spellings would let one traveler appear as two.
            return false;
        }

        var sb = new StringBuilder();
        sb.Append("{\"ciphertext\":");
        DocumentJson.AppendQuoted(sb, ciphertext);
        sb.Append(",\"epk\":");
        DocumentJson.AppendQuoted(sb, epkElement.GetString() ?? "");
        sb.Append(",\"iv\":");
        DocumentJson.AppendQuoted(sb, iv);
        sb.Append(",\"publicId\":");
        DocumentJson.AppendQuoted(sb, publicId);
        sb.Append('}');
        canonical = sb.ToString();
        return true;
    }

    /// <summary>
    /// Version must be the JSON number 1, not a string and not 1.0.
    /// </summary>
    /// <param name="root">The envelope object.</param>
    /// <returns>True when the raw JSON of <c>v</c> is exactly <c>1</c>.</returns>
    private static bool TryVersion(JsonElement root)
    {
        if (!root.TryGetProperty("v", out var version))
        {
            return false;
        }

        var raw = version.GetRawText();
        return raw == "1";
    }

    /// <summary>
    /// The iv is canonical base64url of 12 bytes, the AES-GCM nonce length.
    /// </summary>
    /// <param name="root">The envelope or wrap object.</param>
    /// <param name="iv">The iv text on success, or an empty string on failure.</param>
    /// <returns>True when the iv is present, a string, and canonical base64url of 12 bytes.</returns>
    private static bool TryIv(JsonElement root, out string iv)
    {
        iv = "";
        if (!root.TryGetProperty("iv", out var element) || element.ValueKind != JsonValueKind.String)
        {
            return false;
        }

        iv = element.GetString() ?? "";
        return BytesCodec.TryBase64Url(iv, IvBytes, out _);
    }

    /// <summary>
    /// Ciphertext is canonical base64url. The length includes the 16-byte tag and stops at 64 KiB of payload.
    /// </summary>
    /// <param name="root">The envelope or wrap object.</param>
    /// <param name="ciphertext">The ciphertext text on success, or an empty string on failure.</param>
    /// <returns>True when the ciphertext is canonical base64url whose decoded length is in range.</returns>
    private static bool TryCipher(JsonElement root, out string ciphertext)
    {
        ciphertext = "";
        if (!root.TryGetProperty("ciphertext", out var element) || element.ValueKind != JsonValueKind.String)
        {
            return false;
        }

        ciphertext = element.GetString() ?? "";
        return BytesCodec.TryBase64UrlRange(ciphertext, MinCipherBytes, MaxCipherBytes, out _);
    }

    /// <summary>
    /// Write a draft envelope with keys in a fixed order and the wraps already canonical.
    /// </summary>
    /// <param name="ciphertext">Canonical ciphertext text.</param>
    /// <param name="iv">Canonical iv text.</param>
    /// <param name="wraps">Canonical wrap objects, in the order the client sent them.</param>
    /// <returns>The stored draft JSON.</returns>
    private static string WriteDraft(string ciphertext, string iv, List<string> wraps)
    {
        var sb = new StringBuilder();
        sb.Append("{\"ciphertext\":");
        DocumentJson.AppendQuoted(sb, ciphertext);
        sb.Append(",\"iv\":");
        DocumentJson.AppendQuoted(sb, iv);
        sb.Append(",\"v\":1,\"wraps\":[");
        for (var i = 0; i < wraps.Count; i++)
        {
            if (i > 0)
            {
                sb.Append(',');
            }

            sb.Append(wraps[i]);
        }

        sb.Append("]}");
        return sb.ToString();
    }

    /// <summary>
    /// Write a link envelope with keys in a fixed order.
    /// </summary>
    /// <param name="ciphertext">Canonical ciphertext text.</param>
    /// <param name="iv">Canonical iv text.</param>
    /// <returns>The stored link JSON.</returns>
    private static string WriteLink(string ciphertext, string iv)
    {
        var sb = new StringBuilder();
        sb.Append("{\"ciphertext\":");
        DocumentJson.AppendQuoted(sb, ciphertext);
        sb.Append(",\"iv\":");
        DocumentJson.AppendQuoted(sb, iv);
        sb.Append(",\"v\":1}");
        return sb.ToString();
    }

    /// <summary>
    /// True when the object has each named key once and no others. Extra fields would be stored and could change the bytes.
    /// </summary>
    /// <param name="element">The JSON object to inspect.</param>
    /// <param name="keys">The exact key set.</param>
    /// <returns>True when the names match and none is repeated.</returns>
    private static bool HasExactKeys(JsonElement element, params string[] keys)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var property in element.EnumerateObject())
        {
            if (!seen.Add(property.Name))
            {
                return false;
            }
        }

        if (seen.Count != keys.Length)
        {
            return false;
        }

        foreach (var key in keys)
        {
            if (!seen.Contains(key))
            {
                return false;
            }
        }

        return true;
    }
}
