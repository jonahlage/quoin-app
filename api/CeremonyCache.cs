namespace Quoin;

/// <summary>
/// WebAuthn challenges for this process. They last five minutes and are not a
/// table, so a restart drops them and they never land in the database file.
/// </summary>
public sealed class CeremonyCache
{
    private const long LifetimeMs = 5 * 60 * 1000;

    private readonly object _gate = new();
    private readonly Dictionary<string, Entry> _entries = new();

    /// <summary>
    /// Remember the options JSON for a challenge. A second put for the same
    /// kind and challenge replaces the first, which keeps a retried ceremony on one record.
    /// </summary>
    /// <param name="kind">The ceremony kind, so a registration challenge cannot be spent as an assertion.</param>
    /// <param name="challenge">The challenge string the browser will echo.</param>
    /// <param name="optionsJson">The options JSON the authenticator must match.</param>
    /// <param name="ownerKeyHash">The desk this registration belongs to, or null for a discoverable sign-in.</param>
    /// <remarks>Expired entries are pruned under the lock before the new one is stored. Nothing is written to SQLite.</remarks>
    public void Put(string kind, string challenge, string optionsJson, string? ownerKeyHash)
    {
        var now = Environment.TickCount64;
        lock (_gate)
        {
            Prune(now);
            _entries[Key(kind, challenge)] = new Entry(optionsJson, ownerKeyHash, now);
        }
    }

    /// <summary>
    /// Take a challenge once. Callers that only need success or failure use this
    /// and ignore the reason the other overload returns.
    /// </summary>
    /// <param name="kind">The ceremony kind that stored the challenge.</param>
    /// <param name="challenge">The challenge echoed by the authenticator.</param>
    /// <param name="ownerKeyHash">The desk that must match a registration, or null for sign-in.</param>
    /// <param name="optionsJson">The stored options on success, or an empty string on failure.</param>
    /// <returns>True when the challenge was still live and belonged to this desk.</returns>
    public bool TryTake(string kind, string challenge, string? ownerKeyHash, out string optionsJson)
    {
        return TryTake(kind, challenge, ownerKeyHash, out optionsJson, out _);
    }

    /// <summary>
    /// Remove a challenge and return its options only when it is still inside
    /// the five minutes and was stored for this desk. A miss, an expiry, and a
    /// desk mismatch all fail, and the mismatch uses the same reason as a miss
    /// so the two cases are not distinguishable to the client.
    /// </summary>
    /// <param name="kind">The ceremony kind that stored the challenge.</param>
    /// <param name="challenge">The challenge echoed by the authenticator.</param>
    /// <param name="ownerKeyHash">The desk that must match a registration, or null for sign-in.</param>
    /// <param name="optionsJson">The stored options on success, or an empty string on failure.</param>
    /// <param name="reason">Empty on success. Otherwise <c>challenge missing</c> or <c>challenge expired</c>.</param>
    /// <returns>True only when the challenge was present, unexpired, and stored for this desk.</returns>
    /// <remarks>The entry is removed even when it later fails the expiry or desk check, so a challenge is single-use.</remarks>
    public bool TryTake(string kind, string challenge, string? ownerKeyHash, out string optionsJson, out string reason)
    {
        var now = Environment.TickCount64;
        lock (_gate)
        {
            var key = Key(kind, challenge);
            // Remove first: a taken challenge cannot be replayed, including one that turns out to be expired.
            var found = _entries.Remove(key, out var entry);
            Prune(now);
            if (!found || entry is null)
            {
                optionsJson = "";
                reason = "challenge missing";
                return false;
            }

            if (now - entry.StoredAt >= LifetimeMs)
            {
                optionsJson = "";
                reason = "challenge expired";
                return false;
            }

            if (entry.OwnerKeyHash != ownerKeyHash)
            {
                optionsJson = "";
                // Same reason as a miss, so a caller cannot tell a stolen challenge from an unknown one.
                reason = "challenge missing";
                return false;
            }

            optionsJson = entry.OptionsJson;
            reason = "";
            return true;
        }
    }

    /// <summary>
    /// Drop expired challenges. Called while the lock is already held.
    /// </summary>
    /// <param name="now">The current <see cref="Environment.TickCount64"/> stamp.</param>
    private void Prune(long now)
    {
        List<string>? drop = null;
        foreach (var pair in _entries)
        {
            if (now - pair.Value.StoredAt >= LifetimeMs)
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
            _entries.Remove(key);
        }
    }

    /// <summary>
    /// One dictionary key for a ceremony kind and its challenge, so a registration
    /// challenge cannot be spent as an assertion.
    /// </summary>
    /// <param name="kind">Attach or sign.</param>
    /// <param name="challenge">The challenge string.</param>
    /// <returns>The kind, a newline, and the challenge.</returns>
    private static string Key(string kind, string challenge)
    {
        return kind + "\n" + challenge;
    }

    /// <summary>
    /// Options JSON for one challenge, the desk it belongs to, and when it was stored.
    /// </summary>
    /// <param name="OptionsJson">The WebAuthn options returned to the browser.</param>
    /// <param name="OwnerKeyHash">The desk hash for registration, or null for discoverable sign-in.</param>
    /// <param name="StoredAt">The <see cref="Environment.TickCount64"/> stamp when the challenge was cached.</param>
    private sealed record Entry(string OptionsJson, string? OwnerKeyHash, long StoredAt);
}
