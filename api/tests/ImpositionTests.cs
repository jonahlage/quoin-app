using System.Text.Json;
using Xunit;

namespace Quoin.Tests;

public sealed class ImpositionTests
{
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNameCaseInsensitive = true
    };

    [Fact]
    public void Spreads_match_the_fixture_and_pairs_sum_to_n_plus_one()
    {
        var fixture = Load();
        Assert.NotEmpty(fixture.Spreads);

        foreach (var group in fixture.Spreads)
        {
            var actual = Imposition.Sheets(group.PageCount);
            Assert.Equal(group.Sheets.Count, actual.Count);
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
                Assert.Equal(group.PageCount + 1, sheet.Front.Left + sheet.Front.Right);
                Assert.Equal(group.PageCount + 1, sheet.Back.Left + sheet.Back.Right);
            }
        }
    }

    [Fact]
    public void Every_page_appears_once_for_a_seal()
    {
        Assert.True(Imposition.EveryPageOnce(4));
        Assert.True(Imposition.EveryPageOnce(8));
        Assert.True(Imposition.EveryPageOnce(16));
        Assert.False(Imposition.EveryPageOnce(12));
        Assert.False(Imposition.EveryPageOnce(0));
    }

    [Fact]
    public void Sixteen_page_shifts_match_the_fixture()
    {
        var fixture = Load();
        var thin = RequireCreep(fixture, 16, 0.10m);
        var thick = RequireCreep(fixture, 16, 0.20m);

        AssertShifts(thin);
        AssertShifts(thick);
    }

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

    private static void AssertShifts(CreepFile row)
    {
        Assert.Equal(row.PageCount / 4, row.ShiftsMm.Count);
        for (var s = 0; s < row.ShiftsMm.Count; s++)
        {
            Assert.Equal(row.ShiftsMm[s], Imposition.ShiftMm(s, row.ThicknessMm));
        }
    }

    private static CreepFile RequireCreep(FixtureFile fixture, int pageCount, decimal thicknessMm)
    {
        var found = fixture.Creep.FirstOrDefault(row => row.PageCount == pageCount && row.ThicknessMm == thicknessMm);
        Assert.NotNull(found);
        return found;
    }

    private static FixtureFile Load()
    {
        var fixture = JsonSerializer.Deserialize<FixtureFile>(File.ReadAllText(FindFixture()), Json);
        Assert.NotNull(fixture);
        Assert.NotNull(fixture.Spreads);
        Assert.NotNull(fixture.Creep);
        return fixture;
    }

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

    private sealed class FixtureFile
    {
        public List<SpreadFile> Spreads { get; set; } = [];

        public List<CreepFile> Creep { get; set; } = [];
    }

    private sealed class SpreadFile
    {
        public int PageCount { get; set; }

        public List<SheetFile> Sheets { get; set; } = [];
    }

    private sealed class SheetFile
    {
        public int Index { get; set; }

        public PairFile Front { get; set; } = new();

        public PairFile Back { get; set; } = new();
    }

    private sealed class PairFile
    {
        public int Left { get; set; }

        public int Right { get; set; }
    }

    private sealed class CreepFile
    {
        public int PageCount { get; set; }

        public decimal ThicknessMm { get; set; }

        public List<decimal> ShiftsMm { get; set; } = [];
    }
}
