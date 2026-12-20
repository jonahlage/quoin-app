using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Quoin;

/// <summary>
/// Canonical form of a scroll. Keys stay in one order and insignificant
/// whitespace is dropped, so the stored bytes do not depend on how the client formatted the JSON.
/// </summary>
public static class DocumentJson
{
    /// <summary>Largest document JSON accepted or stored, in UTF-8 bytes.</summary>
    public const int MaxBytes = 64 * 1024;

    // Keys sorted, no insignificant whitespace. 0.1 is the shortest decimal.
    /// <summary>The empty booklet used when a draft has no writing yet.</summary>
    public const string Empty =
        """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""";

    /// <summary>
    /// Lowercase hex SHA-256 of the canonical document. Seal checks the client's
    /// claimed hash against this so a swapped body cannot reuse a hash.
    /// </summary>
    /// <param name="canonical">The canonical document bytes as text.</param>
    /// <returns>64 lowercase hex characters.</returns>
    public static string ContentHash(string canonical)
    {
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(canonical));
        return Convert.ToHexString(digest).ToLowerInvariant();
    }

    /// <summary>
    /// Append a JSON string. Other writers use this so envelopes escape quotes the same way a document does.
    /// </summary>
    /// <param name="sb">The builder receiving the quoted string.</param>
    /// <param name="value">The raw text to escape.</param>
    public static void AppendQuoted(StringBuilder sb, string value)
    {
        AppendString(sb, value);
    }

    private static readonly HashSet<string> Plates = new(StringComparer.Ordinal)
    {
        "star",
        "hairline",
        "register",
        "fist",
        "rule",
        "corner"
    };

    /// <summary>
    /// Accept a document that fits in 64 KiB and is a version-1 booklet of 4, 8,
    /// or 16 pages. Returns the canonical JSON and the title, or fails closed on anything else.
    /// </summary>
    /// <param name="json">The posted document.</param>
    /// <param name="canonical">The canonical JSON on success, or an empty string on failure.</param>
    /// <param name="title">The document title on success, or an empty string on failure.</param>
    /// <returns>True when the document parses, canonicalizes, and both the input and the output fit in <see cref="MaxBytes"/>.</returns>
    public static bool TryCanonicalize(string json, out string canonical, out string title)
    {
        canonical = "";
        title = "";
        if (Encoding.UTF8.GetByteCount(json) > MaxBytes)
        {
            return false;
        }

        try
        {
            using var document = JsonDocument.Parse(json, new JsonDocumentOptions
            {
                CommentHandling = JsonCommentHandling.Disallow,
                MaxDepth = 16
            });
            if (!TryCompose(document.RootElement, out canonical, out title))
            {
                canonical = "";
                title = "";
                return false;
            }
        }
        catch (JsonException)
        {
            canonical = "";
            title = "";
            return false;
        }

        // Canonical form can grow if escaping expands the text. Recheck the stored size.
        if (Encoding.UTF8.GetByteCount(canonical) > MaxBytes)
        {
            canonical = "";
            title = "";
            return false;
        }

        return true;
    }

    /// <summary>
    /// Wrap an id, a title, and an already-canonical document. The document is
    /// appended raw because it is JSON, not a string.
    /// </summary>
    /// <param name="id">The draft id.</param>
    /// <param name="title">The document title.</param>
    /// <param name="documentJson">Canonical document JSON.</param>
    /// <returns>JSON with id, title, and document.</returns>
    public static string Envelope(string id, string title, string documentJson)
    {
        var sb = new StringBuilder();
        sb.Append("{\"id\":");
        AppendString(sb, id);
        sb.Append(",\"title\":");
        AppendString(sb, title);
        sb.Append(",\"document\":");
        sb.Append(documentJson);
        sb.Append('}');
        return sb.ToString();
    }

    /// <summary>
    /// Build the canonical string from a parsed object. An absent face stays out
    /// of the bytes. "elegant" and "medieval" are kept. Any other face is rejected.
    /// </summary>
    /// <param name="root">The parsed document root.</param>
    /// <param name="canonical">The canonical JSON on success.</param>
    /// <param name="title">The title on success.</param>
    /// <returns>True when every field and every block is accepted.</returns>
    private static bool TryCompose(JsonElement root, out string canonical, out string title)
    {
        canonical = "";
        title = "";
        if (!TryProps(root, out var props))
        {
            return false;
        }

        // Absent face stays out of the canonical bytes. typed and any other value are rejected.
        string? face = null;
        if (props.ContainsKey("face"))
        {
            if (!HasExactKeys(props, "blocks", "face", "pageCount", "runningHead", "thicknessMm", "title", "version"))
            {
                return false;
            }

            if (props["face"].ValueKind != JsonValueKind.String)
            {
                return false;
            }

            face = props["face"].GetString();
            if (face is not ("elegant" or "medieval"))
            {
                return false;
            }
        }
        else if (!HasExactKeys(props, "blocks", "pageCount", "runningHead", "thicknessMm", "title", "version"))
        {
            return false;
        }

        if (!TryInt(props["version"], out var version) || version != 1)
        {
            return false;
        }

        if (!TryText(props["title"], 120, out title))
        {
            return false;
        }

        if (!TryText(props["runningHead"], 40, out var runningHead))
        {
            return false;
        }

        if (!TryInt(props["pageCount"], out var pageCount) || (pageCount != 4 && pageCount != 8 && pageCount != 16))
        {
            return false;
        }

        if (!TryThickness(props["thicknessMm"], out var thickness))
        {
            return false;
        }

        if (props["blocks"].ValueKind != JsonValueKind.Array)
        {
            return false;
        }

        var blocks = new List<string>();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var block in props["blocks"].EnumerateArray())
        {
            if (blocks.Count >= 64)
            {
                return false;
            }

            if (!TryBlock(block, pageCount, ids, out var written))
            {
                return false;
            }

            blocks.Add(written);
        }

        var sb = new StringBuilder();
        sb.Append("{\"blocks\":[");
        for (var i = 0; i < blocks.Count; i++)
        {
            if (i > 0)
            {
                sb.Append(',');
            }

            sb.Append(blocks[i]);
        }

        sb.Append(']');
        if (face is not null)
        {
            // Face sits between blocks and pageCount so an older document without face keeps its historical bytes.
            sb.Append(",\"face\":");
            AppendString(sb, face);
        }

        sb.Append(",\"pageCount\":");
        sb.Append(pageCount.ToString(CultureInfo.InvariantCulture));
        sb.Append(",\"runningHead\":");
        AppendString(sb, runningHead);
        sb.Append(",\"thicknessMm\":");
        sb.Append(thickness);
        sb.Append(",\"title\":");
        AppendString(sb, title);
        sb.Append(",\"version\":1}");
        canonical = sb.ToString();
        return true;
    }

    /// <summary>
    /// Canonicalize one block. Titles and paragraphs carry text. Figures carry a
    /// caption and one of the named plates. A 65th block, a duplicate id, or an unknown kind fails.
    /// </summary>
    /// <param name="element">One block object.</param>
    /// <param name="pageCount">The booklet size, used to bound the page number.</param>
    /// <param name="ids">Ids already seen in this document. A new id is added on success.</param>
    /// <param name="written">The canonical block JSON on success.</param>
    /// <returns>True when the block is a title, paragraph, or figure with the exact key set.</returns>
    private static bool TryBlock(
        JsonElement element,
        int pageCount,
        HashSet<string> ids,
        out string written)
    {
        written = "";
        if (!TryProps(element, out var props))
        {
            return false;
        }

        if (!props.TryGetValue("kind", out var kindElement) || kindElement.ValueKind != JsonValueKind.String)
        {
            return false;
        }

        var kind = kindElement.GetString();
        if (kind is "title" or "paragraph")
        {
            if (!HasExactKeys(props, "id", "kind", "page", "text"))
            {
                return false;
            }

            var max = kind == "title" ? 80 : 8000;
            if (!TryText(props["text"], max, out var text) || !TryIdentity(props, pageCount, ids, out var id, out var page))
            {
                return false;
            }

            written = WriteTextBlock(kind, id, page, text);
            return true;
        }

        if (kind == "figure")
        {
            if (!HasExactKeys(props, "caption", "id", "kind", "page", "plate"))
            {
                return false;
            }

            if (!TryText(props["caption"], 80, out var caption)
                || !TryIdentity(props, pageCount, ids, out var id, out var page))
            {
                return false;
            }

            if (props["plate"].ValueKind != JsonValueKind.String)
            {
                return false;
            }

            var plate = props["plate"].GetString() ?? "";
            if (!Plates.Contains(plate))
            {
                return false;
            }

            written = WriteFigure(caption, id, page, plate);
            return true;
        }

        return false;
    }

    /// <summary>
    /// Read a block id and page. The id must be new in this document and the page must fall inside the booklet.
    /// </summary>
    /// <param name="props">The block properties.</param>
    /// <param name="pageCount">The booklet size.</param>
    /// <param name="ids">Ids already used. The new id is added when it is accepted.</param>
    /// <param name="id">The block id on success.</param>
    /// <param name="page">The page number on success.</param>
    /// <returns>True when the id is well formed, unused, and the page is in range.</returns>
    private static bool TryIdentity(
        Dictionary<string, JsonElement> props,
        int pageCount,
        HashSet<string> ids,
        out string id,
        out int page)
    {
        id = "";
        page = 0;
        if (props["id"].ValueKind != JsonValueKind.String)
        {
            return false;
        }

        id = props["id"].GetString() ?? "";
        if (!IsBlockId(id) || !ids.Add(id))
        {
            return false;
        }

        return TryInt(props["page"], out page) && page >= 1 && page <= pageCount;
    }

    /// <summary>
    /// A block id is "blk_" plus 12 lowercase hex digits, 16 characters in all.
    /// </summary>
    /// <param name="id">The candidate id.</param>
    /// <returns>True when the id has that shape.</returns>
    private static bool IsBlockId(string id)
    {
        if (id.Length != 16 || !id.StartsWith("blk_", StringComparison.Ordinal))
        {
            return false;
        }

        for (var i = 4; i < id.Length; i++)
        {
            var c = id[i];
            var hex = c is >= '0' and <= '9' or >= 'a' and <= 'f';
            if (!hex)
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>
    /// Write a title or paragraph with keys in canonical order.
    /// </summary>
    /// <param name="kind">title or paragraph.</param>
    /// <param name="id">The block id.</param>
    /// <param name="page">The page number.</param>
    /// <param name="text">The block text.</param>
    /// <returns>Canonical block JSON.</returns>
    private static string WriteTextBlock(string kind, string id, int page, string text)
    {
        var sb = new StringBuilder();
        sb.Append("{\"id\":");
        AppendString(sb, id);
        sb.Append(",\"kind\":");
        AppendString(sb, kind);
        sb.Append(",\"page\":");
        sb.Append(page.ToString(CultureInfo.InvariantCulture));
        sb.Append(",\"text\":");
        AppendString(sb, text);
        sb.Append('}');
        return sb.ToString();
    }

    /// <summary>
    /// Write a figure with keys in canonical order. Kind is fixed in the text because a figure has no other kind.
    /// </summary>
    /// <param name="caption">The figure caption.</param>
    /// <param name="id">The block id.</param>
    /// <param name="page">The page number.</param>
    /// <param name="plate">One of the named plates.</param>
    /// <returns>Canonical figure JSON.</returns>
    private static string WriteFigure(string caption, string id, int page, string plate)
    {
        var sb = new StringBuilder();
        sb.Append("{\"caption\":");
        AppendString(sb, caption);
        sb.Append(",\"id\":");
        AppendString(sb, id);
        sb.Append(",\"kind\":\"figure\",\"page\":");
        sb.Append(page.ToString(CultureInfo.InvariantCulture));
        sb.Append(",\"plate\":");
        AppendString(sb, plate);
        sb.Append('}');
        return sb.ToString();
    }

    /// <summary>
    /// Copy an object's properties. A duplicate key fails, so the canonical form cannot pick one and hide the other.
    /// </summary>
    /// <param name="element">The JSON value, which must be an object.</param>
    /// <param name="props">The property map on success.</param>
    /// <returns>True when the value is an object with unique keys.</returns>
    private static bool TryProps(JsonElement element, out Dictionary<string, JsonElement> props)
    {
        props = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        if (element.ValueKind != JsonValueKind.Object)
        {
            return false;
        }

        foreach (var property in element.EnumerateObject())
        {
            if (!props.TryAdd(property.Name, property.Value))
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>
    /// True when the object has these keys and no others. Extra fields would survive a round trip and change the hash.
    /// </summary>
    /// <param name="props">The property map.</param>
    /// <param name="keys">The exact key set.</param>
    /// <returns>True when the counts match and every named key is present.</returns>
    private static bool HasExactKeys(Dictionary<string, JsonElement> props, params string[] keys)
    {
        if (props.Count != keys.Length)
        {
            return false;
        }

        foreach (var key in keys)
        {
            if (!props.ContainsKey(key))
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>
    /// Read a non-negative integer written without a sign, a fraction, or a leading zero.
    /// </summary>
    /// <param name="element">The JSON number.</param>
    /// <param name="value">The parsed integer on success.</param>
    /// <returns>True when the raw text is digits only.</returns>
    private static bool TryInt(JsonElement element, out int value)
    {
        value = 0;
        if (element.ValueKind != JsonValueKind.Number)
        {
            return false;
        }

        var raw = element.GetRawText();
        if (raw.Length == 0 || raw.Length > 9)
        {
            return false;
        }

        foreach (var c in raw)
        {
            if (c is < '0' or > '9')
            {
                return false;
            }
        }

        if (raw.Length > 1 && raw[0] == '0')
        {
            return false;
        }

        return int.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out value);
    }

    /// <summary>
    /// Read a string no longer than <paramref name="max"/> characters. The limit is on the text, not the JSON encoding.
    /// </summary>
    /// <param name="element">The JSON value.</param>
    /// <param name="max">The longest accepted character count.</param>
    /// <param name="text">The string on success, or an empty string on failure.</param>
    /// <returns>True when the value is a string within the limit.</returns>
    private static bool TryText(JsonElement element, int max, out string text)
    {
        text = "";
        if (element.ValueKind != JsonValueKind.String)
        {
            return false;
        }

        text = element.GetString() ?? "";
        return text.Length <= max;
    }

    /// <summary>
    /// Paper thickness in millimetres, from 0.08 to 0.30. The canonical text is
    /// the shortest decimal, so 0.30 is stored as 0.3, the same way 0.1 is stored on an empty document.
    /// </summary>
    /// <param name="element">The thicknessMm value.</param>
    /// <param name="canonical">The shortest decimal text on success.</param>
    /// <returns>True when the number is inside the allowed range.</returns>
    private static bool TryThickness(JsonElement element, out string canonical)
    {
        canonical = "";
        if (element.ValueKind != JsonValueKind.Number || !element.TryGetDecimal(out var value))
        {
            return false;
        }

        if (value < 0.08m || value > 0.30m)
        {
            return false;
        }

        canonical = value.ToString("0.#############################", CultureInfo.InvariantCulture);
        return canonical.Length > 0;
    }

    /// <summary>
    /// Append a quoted JSON string. Control characters become short escapes so the canonical bytes are one line.
    /// </summary>
    /// <param name="sb">The builder receiving the quoted string.</param>
    /// <param name="value">The raw text.</param>
    private static void AppendString(StringBuilder sb, string value)
    {
        sb.Append('"');
        foreach (var c in value)
        {
            switch (c)
            {
                case '"':
                    sb.Append("\\\"");
                    break;
                case '\\':
                    sb.Append("\\\\");
                    break;
                case '\b':
                    sb.Append("\\b");
                    break;
                case '\f':
                    sb.Append("\\f");
                    break;
                case '\n':
                    sb.Append("\\n");
                    break;
                case '\r':
                    sb.Append("\\r");
                    break;
                case '\t':
                    sb.Append("\\t");
                    break;
                default:
                    if (c < 0x20)
                    {
                        sb.Append("\\u");
                        sb.Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                    }
                    else
                    {
                        sb.Append(c);
                    }

                    break;
            }
        }

        sb.Append('"');
    }
}
