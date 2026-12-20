namespace Quoin;

/// <summary>
/// Sliding window of recent hits, kept in memory. A restart clears the counters.
/// Address hashes leave with the window instead of being written down.
/// </summary>
public sealed class RateWindow
{
    /// <summary>How many seals one desk or address may make in ten minutes.</summary>
    public const int SealLimit = 10;

    /// <summary>How many marks one desk or address may add in ten minutes.</summary>
    public const int MarkLimit = 30;

    /// <summary>How many passkey assertions one desk or address may send in ten minutes.</summary>
    public const int AssertionLimit = 10;

    private const long WindowMs = 10 * 60 * 1000;

    private readonly object _gate = new();
    private readonly Dictionary<string, List<long>> _hits = new();

    /// <summary>
    /// Count one hit for <paramref name="key"/> when the last ten minutes are
    /// still under <paramref name="limit"/>. Returns false when the caller should refuse the request.
    /// </summary>
    /// <param name="key">The bucket, usually a desk hash or a hashed remote address. The raw address is not stored.</param>
    /// <param name="limit">The most hits this key may have inside the window, including this one.</param>
    /// <returns>True when the hit was recorded. False when the window is already full, in which case nothing is added.</returns>
    /// <remarks>The window lives only in this process. A restart forgets every counter.</remarks>
    public bool TryConsume(string key, int limit)
    {
        var now = Environment.TickCount64;
        lock (_gate)
        {
            // Drop expired hits first so a key that went quiet can be used again.
            Prune(now);
            if (!_hits.TryGetValue(key, out var hits))
            {
                hits = [];
                _hits[key] = hits;
            }

            if (hits.Count >= limit)
            {
                // Refuse without recording, so a flood does not push the window further out.
                return false;
            }

            hits.Add(now);
            return true;
        }
    }

    /// <summary>
    /// Forget hits older than ten minutes, and forget keys that have none left.
    /// </summary>
    /// <param name="now">The current <see cref="Environment.TickCount64"/> stamp, taken under the lock.</param>
    /// <remarks>Called only while <see cref="_gate"/> is held. Empty keys are removed so the dictionary does not keep idle hashes.</remarks>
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
