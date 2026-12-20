namespace Quoin;

/// <summary>
/// Saddle-stitch spreads used when a scroll is sealed. The numbers are checked
/// against spec/imposition.json.
/// </summary>
public static class Imposition
{
    /// <summary>
    /// The two page numbers that sit side by side on one side of a sheet.
    /// </summary>
    /// <param name="Left">The page printed on the left of this side.</param>
    /// <param name="Right">The page printed on the right of this side.</param>
    public readonly record struct Pair(int Left, int Right);

    /// <summary>
    /// One physical sheet. Index 0 is the outer sheet. Front and back each hold a pair.
    /// </summary>
    /// <param name="Index">Zero-based sheet index, outer sheet first.</param>
    /// <param name="Front">The pair on the front of the sheet.</param>
    /// <param name="Back">The pair on the back of the sheet.</param>
    public readonly record struct Sheet(int Index, Pair Front, Pair Back);

    /// <summary>
    /// Build the sheet list for a booklet of 4, 8, or 16 pages. Other counts are
    /// not a Quoin signature, so they throw rather than invent a layout.
    /// </summary>
    /// <param name="pageCount">Must be 4, 8, or 16.</param>
    /// <returns>One sheet per four pages, outer sheet first.</returns>
    /// <exception cref="ArgumentOutOfRangeException">Thrown when <paramref name="pageCount"/> is not a Quoin signature.</exception>
    public static IReadOnlyList<Sheet> Sheets(int pageCount)
    {
        if (pageCount is not (4 or 8 or 16))
        {
            throw new ArgumentOutOfRangeException(nameof(pageCount));
        }

        var count = pageCount / 4;
        var sheets = new Sheet[count];
        for (var s = 0; s < count; s++)
        {
            // Outer sheet holds the last page beside page 1. Each inner sheet steps two pages inward on both sides.
            sheets[s] = new Sheet(
                s,
                new Pair(pageCount - (2 * s), 1 + (2 * s)),
                new Pair(2 + (2 * s), pageCount - 1 - (2 * s)));
        }

        return sheets;
    }

    /// <summary>
    /// True when the spreads place every page from 1 through <paramref name="pageCount"/>
    /// once. Seal refuses a booklet that skips or repeats a page.
    /// </summary>
    /// <param name="pageCount">The claimed booklet size.</param>
    /// <returns>True only for 4, 8, or 16 when every page appears exactly once across the sheets.</returns>
    public static bool EveryPageOnce(int pageCount)
    {
        if (pageCount is not (4 or 8 or 16))
        {
            return false;
        }

        var seen = new HashSet<int>();
        foreach (var sheet in Sheets(pageCount))
        {
            foreach (var page in new[] { sheet.Front.Left, sheet.Front.Right, sheet.Back.Left, sheet.Back.Right })
            {
                if (page < 1 || page > pageCount || !seen.Add(page))
                {
                    return false;
                }
            }
        }

        return seen.Count == pageCount;
    }

    /// <summary>
    /// Millimetres this sheet shifts toward the gutter so the outer pages still
    /// line up after the inner sheets stack up. Sheet 0 is the outer sheet and does not move.
    /// </summary>
    /// <param name="sheetIndex">Zero-based sheet index.</param>
    /// <param name="thicknessMm">Paper thickness of one sheet, in millimetres.</param>
    /// <returns>The inward shift for that sheet.</returns>
    public static decimal ShiftMm(int sheetIndex, decimal thicknessMm)
    {
        return sheetIndex * thicknessMm;
    }
}
