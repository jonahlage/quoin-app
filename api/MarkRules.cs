using System.Text.Json;

namespace Quoin;

/// <summary>
/// A reader's note before it is stored: which block, the character range, and the text.
/// The server checks the range against the sealed document and does not read the note itself.
/// </summary>
/// <param name="BlockId">The block the mark sits on.</param>
/// <param name="RangeStart">The first character of the range, inclusive.</param>
/// <param name="RangeEnd">The character after the range.</param>
/// <param name="Kind">The mark kind the client named. The range check does not inspect it.</param>
/// <param name="Body">The note text. This check treats it as opaque.</param>
/// <param name="Label">An optional label. It may be left unset.</param>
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
    /// <param name="documentJson">The sealed document JSON. The server reads block ids, kinds, and text lengths only.</param>
    /// <param name="draft">The mark whose block and range are checked.</param>
    /// <returns>True when the named block exists and the range fits that block. False for a missing block, a bad range, or JSON that will not parse.</returns>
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
                    // A figure is marked as a whole. Any other range would invent a character span the plate does not have.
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
                // The end may equal the length, which is an empty mark at the end of the text. A longer end is past the block.
                return draft.RangeEnd <= text.Length;
            }
        }
        catch (JsonException)
        {
            // Unreadable JSON is not a document a mark can sit on.
            return false;
        }

        // The loop finished without finding the block id.
        return false;
    }
}
