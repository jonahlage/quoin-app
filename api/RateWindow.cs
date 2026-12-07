namespace Quoin;

/// <summary>
/// Sliding window of recent hits, kept in memory. A restart clears the counters.
/// Address hashes leave with the window instead of being written down.
/// </summary>
public sealed class RateWindow
{
    public const int SealLimit = 10;
    public const int MarkLimit = 30;
    public const int AssertionLimit = 10;

    private const long WindowMs = 10 * 60 * 1000;

    private readonly object _gate = new();
    private readonly Dictionary<string, List<long>> _hits = new();

    /// <summary>
    /// Count one hit for <paramref name="key"/> when the last ten minutes are
    /// still under <paramref name="limit"/>. Returns false when the caller should refuse the request.
    /// </summary>
    public bool TryConsume(string key, int limit)
    {
        var now = Environment.TickCount64;
        lock (_gate)
        {
            Prune(now);
            if (!_hits.TryGetValue(key, out var hits))
            {
                hits = [];
                _hits[key] = hits;
            }

            if (hits.Count >= limit)
            {
                return false;
            }

            hits.Add(now);
            return true;
        }
    }

    /// <summary>
    /// Forget hits older than ten minutes, and forget keys that have none left.
    /// </summary>
    private void Prune(long now)
    {
        List<string>? drop = null;
        foreach (var pair in _hits)
        {
            pair.Value.RemoveAll(stamp => now - stamp >= WindowMs);
            if (pair.Value.Count == 0)
            {
                drop ??= [];
                drop.Add(pair.Key);
            }
        }

        if (drop is null)
        {
            return;
        }

        foreach (var key in drop)
        {
            _hits.Remove(key);
        }
    }
}
