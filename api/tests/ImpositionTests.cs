using System.Text.Json;
using Xunit;

namespace Quoin.Tests;

/// <summary>
/// Checks saddle-stitch spreads and creep against spec/imposition.json. Seal uses the same numbers.
/// </summary>
public sealed class ImpositionTests
{
    /// <summary>Deserializer options that ignore property-name case in the fixture file.</summary>
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNameCaseInsensitive = true
    };

    /// <summary>
    /// Each fixture group must match <see cref="Imposition.Sheets"/>, and every pair on a sheet must sum to page count plus one.
    /// </summary>
    /// <remarks>
    /// Side effects: reads spec/imposition.json. No database or HTTP.
    /// </remarks>
    [Fact]
    public void Spreads_match_the_fixture_and_pairs_sum_to_n_plus_one()
    {
        var fixture = Load();
        Assert.NotEmpty(fixture.Spreads);

        foreach (var group in fixture.Spreads)
        {
            var actual = Imposition.Sheets(group.PageCount);
            Assert.Equal(group.Sheets.Count, actual.Count);
            // A booklet of N pages is N/4 sheets; each sheet holds four page numbers.
            Assert.Equal(group.PageCount / 4, actual.Count);

            for (var i = 0; i < actual.Count; i++)
            {
                var expect = group.Sheets[i];
                var sheet = actual[i];
                Assert.Equal(expect.Index, sheet.Index);
                Assert.Equal(expect.Front.Left, sheet.Front.Left);
                Assert.Equal(expect.Front.Right, sheet.Front.Right);
                Assert.Equal(expect.Back.Left, sheet.Back.Left);
                Assert.Equal(expect.Back.Right, sheet.Back.Right);
                // Facing pages on one side of a sheet always add to N+1 in a saddle-stitch signature.
                Assert.Equal(group.PageCount + 1, sheet.Front.Left + sheet.Front.Right);
                Assert.Equal(group.PageCount + 1, sheet.Back.Left + sheet.Back.Right);
            }
        }
    }

    /// <summary>
    /// Seal accepts 4, 8, and 16 page booklets and refuses counts that skip or invent a signature.
    /// </summary>
    /// <remarks>
    /// Side effects: none.
    /// </remarks>
    [Fact]
    public void Every_page_appears_once_for_a_seal()
    {
        Assert.True(Imposition.EveryPageOnce(4));
        Assert.True(Imposition.EveryPageOnce(8));
        Assert.True(Imposition.EveryPageOnce(16));
        // 12 and 0 are not Quoin signatures, so EveryPageOnce must refuse them rather than invent a layout.
        Assert.False(Imposition.EveryPageOnce(12));
        Assert.False(Imposition.EveryPageOnce(0));
    }

    /// <summary>
    /// Sixteen-page creep at 0.10 mm and 0.20 mm must match the fixture shifts.
    /// </summary>
    /// <remarks>
    /// Side effects: reads spec/imposition.json.
    /// </remarks>
    [Fact]
    public void Sixteen_page_shifts_match_the_fixture()
    {
        var fixture = Load();
        var thin = RequireCreep(fixture, 16, 0.10m);
        var thick = RequireCreep(fixture, 16, 0.20m);

        AssertShifts(thin);
        AssertShifts(thick);
    }

    /// <summary>
    /// At the same sheet index, a thicker sheet must never shift less than a thinner one.
    /// </summary>
    /// <remarks>
    /// Side effects: reads spec/imposition.json.
    /// </remarks>
    [Fact]
    public void Thicker_sheet_never_shifts_less_at_the_same_index()
    {
        var fixture = Load();
        Assert.NotEmpty(fixture.Creep);

        for (var i = 0; i < fixture.Creep.Count; i++)
        {
            for (var j = 0; j < fixture.Creep.Count; j++)
            {
                var higher = fixture.Creep[i];
                var lower = fixture.Creep[j];
                // Only compare rows that share a page count and where the first sheet is strictly thicker.
                if (higher.PageCount != lower.PageCount || higher.ThicknessMm <= lower.ThicknessMm)
                {
                    continue;
                }

                var count = Math.Max(higher.ShiftsMm.Count, lower.ShiftsMm.Count);
                for (var s = 0; s < count; s++)
                {
                    var thick = Imposition.ShiftMm(s, higher.ThicknessMm);
                    var thin = Imposition.ShiftMm(s, lower.ThicknessMm);
                    Assert.True(thick >= thin, $"sheet {s} shifted less at {higher.ThicknessMm} than at {lower.ThicknessMm}");
                }
            }
        }
    }

    /// <summary>
    /// Compare one creep row to <see cref="Imposition.ShiftMm"/> for every sheet in that booklet.
    /// </summary>
    /// <param name="row">The fixture row whose page count, thickness, and shifts are under test.</param>
    /// <remarks>
    /// Side effects: fails the test when a shift or the sheet count does not match.
    /// </remarks>
    private static void AssertShifts(CreepFile row)
    {
        Assert.Equal(row.PageCount / 4, row.ShiftsMm.Count);
        for (var s = 0; s < row.ShiftsMm.Count; s++)
        {
            Assert.Equal(row.ShiftsMm[s], Imposition.ShiftMm(s, row.ThicknessMm));
        }
    }

    /// <summary>
    /// Find the creep row for one page count and thickness. The fixture is incomplete if that row is missing.
    /// </summary>
    /// <param name="fixture">The loaded imposition fixture.</param>
    /// <param name="pageCount">Booklet page count to look up.</param>
    /// <param name="thicknessMm">Sheet thickness in millimetres to look up.</param>
    /// <returns>The matching creep row.</returns>
    private static CreepFile RequireCreep(FixtureFile fixture, int pageCount, decimal thicknessMm)
    {
        var found = fixture.Creep.FirstOrDefault(row => row.PageCount == pageCount && row.ThicknessMm == thicknessMm);
        Assert.NotNull(found);
        return found;
    }

    /// <summary>
    /// Read spec/imposition.json from above the test output.
    /// </summary>
    /// <returns>The deserialized fixture, with spreads and creep present.</returns>
    /// <remarks>
    /// Side effects: reads a file from disk.
    /// </remarks>
    private static FixtureFile Load()
    {
        var fixture = JsonSerializer.Deserialize<FixtureFile>(File.ReadAllText(FindFixture()), Json);
        Assert.NotNull(fixture);
        Assert.NotNull(fixture.Spreads);
        Assert.NotNull(fixture.Creep);
        return fixture;
    }

    /// <summary>
    /// Walk up from the test output until spec/imposition.json is found.
    /// </summary>
    /// <returns>The absolute path of the fixture file.</returns>
    /// <exception cref="InvalidOperationException">Thrown when the fixture is not above the test output.</exception>
    private static string FindFixture()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, "spec", "imposition.json");
            if (File.Exists(candidate))
            {
                return candidate;
            }

            dir = dir.Parent;
        }

        throw new InvalidOperationException("spec/imposition.json was not found above the test output.");
    }

    /// <summary>
    /// Root of spec/imposition.json: the spread groups and the creep rows.
    /// </summary>
    private sealed class FixtureFile
    {
        /// <summary>Spread groups, one per booklet page count.</summary>
        public List<SpreadFile> Spreads { get; set; } = [];

        /// <summary>Creep rows, one per page count and thickness pair.</summary>
        public List<CreepFile> Creep { get; set; } = [];
    }

    /// <summary>
    /// One booklet's sheet list as stored in the fixture.
    /// </summary>
    private sealed class SpreadFile
    {
        /// <summary>Page count of this booklet: 4, 8, or 16.</summary>
        public int PageCount { get; set; }

        /// <summary>Sheets in outer-to-inner order.</summary>
        public List<SheetFile> Sheets { get; set; } = [];
    }

    /// <summary>
    /// One physical sheet in the fixture.
    /// </summary>
    private sealed class SheetFile
    {
        /// <summary>0 is the outer sheet.</summary>
        public int Index { get; set; }

        /// <summary>Pages on the front of the sheet.</summary>
        public PairFile Front { get; set; } = new();

        /// <summary>Pages on the back of the sheet.</summary>
        public PairFile Back { get; set; } = new();
    }

    /// <summary>
    /// The two page numbers that sit side by side on one side of a sheet.
    /// </summary>
    private sealed class PairFile
    {
        /// <summary>Left-hand page number.</summary>
        public int Left { get; set; }

        /// <summary>Right-hand page number.</summary>
        public int Right { get; set; }
    }

    /// <summary>
    /// Creep shifts for one page count and sheet thickness.
    /// </summary>
    private sealed class CreepFile
    {
        /// <summary>Booklet page count this row belongs to.</summary>
        public int PageCount { get; set; }

        /// <summary>Sheet thickness in millimetres.</summary>
        public decimal ThicknessMm { get; set; }

        /// <summary>Shift in millimetres for each sheet, outer sheet first.</summary>
        public List<decimal> ShiftsMm { get; set; } = [];
    }
}
