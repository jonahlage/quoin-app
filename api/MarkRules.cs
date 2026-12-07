using System.Text.Json;

namespace Quoin;

/// <summary>
/// A reader's note before it is stored: which block, the character range, and the text.
/// The server checks the range against the sealed document and does not read the note itself.
/// </summary>
public sealed record MarkDraft(
    string BlockId,
    int RangeStart,
    int RangeEnd,
    string Kind,
    string Body,
    string? Label);

/// <summary>
/// Checks that a mark lands on a real block. The note body stays opaque; only the range is inspected.
/// </summary>
public static class MarkRules
{
    /// <summary>
    /// A mark fits when its block is a figure marked as a whole (range 0,0) or a
    /// title or paragraph whose text is at least as long as the range end.
    /// Anything else, including a document that will not parse, is refused.
    /// </summary>
    public static bool Fits(string documentJson, MarkDraft draft)
    {
        try
        {
            using var document = JsonDocument.Parse(documentJson);
            if (!document.RootElement.TryGetProperty("blocks", out var blocks)
                || blocks.ValueKind != JsonValueKind.Array)
            {
                return false;
            }

            foreach (var block in blocks.EnumerateArray())
            {
                if (!block.TryGetProperty("id", out var idElement)
                    || idElement.ValueKind != JsonValueKind.String
                    || idElement.GetString() != draft.BlockId)
                {
                    continue;
                }

                if (!block.TryGetProperty("kind", out var kindElement)
                    || kindElement.ValueKind != JsonValueKind.String)
                {
                    return false;
                }

                var kind = kindElement.GetString();
                if (kind == "figure")
                {
                    return draft.RangeStart == 0 && draft.RangeEnd == 0;
                }

                if (kind is not ("title" or "paragraph"))
                {
                    return false;
                }

                if (!block.TryGetProperty("text", out var textElement)
                    || textElement.ValueKind != JsonValueKind.String)
                {
                    return false;
                }

                var text = textElement.GetString() ?? "";
                return draft.RangeEnd <= text.Length;
            }
        }
        catch (JsonException)
        {
            return false;
        }

        return false;
    }
}
