using System.Globalization;
using System.Text.Json;

namespace Quoin;

/// <summary>
/// What the owner sends to seal a scroll: how long the link lasts, the hash, the booklet size, and the two cipher objects.
/// </summary>
/// <param name="Days">How many days the proof link stays live, from 1 to 30. Omitted days become 7.</param>
/// <param name="ContentHash">64 lowercase hex characters the client claims for the sealed document.</param>
/// <param name="PageCount">Booklet size: 4, 8, or 16.</param>
/// <param name="ThicknessMm">Paper thickness in millimetres, from 0.08 to 0.30.</param>
/// <param name="Envelope">The sealed-link cipher envelope in canonical form.</param>
/// <param name="LinkWrap">The owner's wrap of the link key, in canonical form.</param>
public sealed record SealRequest(
    int Days,
    string ContentHash,
    int PageCount,
    decimal ThicknessMm,
    string Envelope,
    string LinkWrap);

/// <summary>
/// Parses a seal body and rejects anything that is not the exact field set.
/// </summary>
public static class SealRequests
{
    /// <summary>
    /// Read a seal body. Days defaults to 7 when omitted and must be 1 through 30 when present.
    /// The envelope and the link wrap are stored in their canonical cipher form.
    /// </summary>
    /// <param name="json">The posted body.</param>
    /// <param name="request">The parsed request on success. On failure the fields are zero or empty.</param>
    /// <returns>True when every required field is present, no extra field is present, and the cipher objects canonicalize.</returns>
    public static bool TryParse(string json, out SealRequest request)
    {
        request = new SealRequest(0, "", 0, 0, "", "");
        if (string.IsNullOrWhiteSpace(json))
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

            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var property in document.RootElement.EnumerateObject())
            {
                // A repeated name or an unknown name would let two readings of the same body disagree.
                if (!seen.Add(property.Name))
                {
                    return false;
                }

                if (property.Name is not ("days" or "contentHash" or "pageCount" or "thicknessMm" or "envelope" or "linkWrap"))
                {
                    return false;
                }
            }

            if (!seen.Contains("contentHash")
                || !seen.Contains("pageCount")
                || !seen.Contains("thicknessMm")
                || !seen.Contains("envelope")
                || !seen.Contains("linkWrap"))
            {
                return false;
            }

            var days = 7;
            if (seen.Contains("days"))
            {
                if (!TryDays(document.RootElement.GetProperty("days"), out days))
                {
                    return false;
                }
            }

            var hashElement = document.RootElement.GetProperty("contentHash");
            if (hashElement.ValueKind != JsonValueKind.String)
            {
                return false;
            }

            var hash = hashElement.GetString() ?? "";
            if (hash.Length != 64 || !IsLowerHex(hash))
            {
                return false;
            }

            if (!TryPageCount(document.RootElement.GetProperty("pageCount"), out var pageCount))
            {
                return false;
            }

            if (!TryThickness(document.RootElement.GetProperty("thicknessMm"), out var thickness))
            {
                return false;
            }

            var envelopeElement = document.RootElement.GetProperty("envelope");
            if (envelopeElement.ValueKind != JsonValueKind.Object
                || !CipherEnvelope.TryLink(envelopeElement.GetRawText(), out var envelope))
            {
                return false;
            }

            var wrapElement = document.RootElement.GetProperty("linkWrap");
            if (wrapElement.ValueKind != JsonValueKind.Object
                || !CipherEnvelope.TryWrap(wrapElement.GetRawText(), out var linkWrap))
            {
                return false;
            }

            request = new SealRequest(days, hash, pageCount, thickness, envelope, linkWrap);
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    /// <summary>
    /// A whole number of days from 1 to 30. The link expires that many days after the seal.
    /// </summary>
    /// <param name="element">The days value.</param>
    /// <param name="days">The parsed day count on success.</param>
    /// <returns>True when the value is a whole number from 1 to 30.</returns>
    private static bool TryDays(JsonElement element, out int days)
    {
        days = 0;
        if (!TryWhole(element, 2, out days))
        {
            return false;
        }

        return days is >= 1 and <= 30;
    }

    /// <summary>
    /// Page count must be a signature Quoin prints: 4, 8, or 16.
    /// </summary>
    /// <param name="element">The pageCount value.</param>
    /// <param name="pageCount">The parsed count on success.</param>
    /// <returns>True when the value is 4, 8, or 16.</returns>
    private static bool TryPageCount(JsonElement element, out int pageCount)
    {
        pageCount = 0;
        if (!TryWhole(element, 2, out pageCount))
        {
            return false;
        }

        return pageCount is 4 or 8 or 16;
    }

    /// <summary>
    /// Read a non-negative integer with no sign, fraction, exponent, or leading zero.
    /// </summary>
    /// <param name="element">The JSON number.</param>
    /// <param name="maxDigits">The most digits accepted.</param>
    /// <param name="value">The parsed integer on success.</param>
    /// <returns>True when the raw text is digits only and parses.</returns>
    private static bool TryWhole(JsonElement element, int maxDigits, out int value)
    {
        value = 0;
        if (element.ValueKind != JsonValueKind.Number)
        {
            return false;
        }

        var raw = element.GetRawText();
        if (raw.Length == 0 || raw.Length > maxDigits)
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
    /// Paper thickness in millimetres, the same 0.08 to 0.30 range the document allows.
    /// </summary>
    /// <param name="element">The thicknessMm value.</param>
    /// <param name="thickness">The parsed thickness on success.</param>
    /// <returns>True when the number is inside the allowed range.</returns>
    private static bool TryThickness(JsonElement element, out decimal thickness)
    {
        thickness = 0;
        if (element.ValueKind != JsonValueKind.Number || !element.TryGetDecimal(out thickness))
        {
            return false;
        }

        return thickness >= 0.08m && thickness <= 0.30m;
    }

    /// <summary>
    /// True when every character is a lowercase hex digit. The content hash is compared in that form.
    /// </summary>
    /// <param name="value">The claimed hash text.</param>
    /// <returns>True when every character is 0-9 or a-f.</returns>
    private static bool IsLowerHex(string value)
    {
        foreach (var c in value)
        {
            if (c is not (>= '0' and <= '9' or >= 'a' and <= 'f'))
            {
                return false;
            }
        }

        return true;
    }
}
