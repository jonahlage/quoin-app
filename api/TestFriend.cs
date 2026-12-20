using System.Security.Cryptography;
using System.Text;

namespace Quoin;

/// <summary>
/// A cabin the shortcut can send a scroll to and get back, without a second traveler.
/// Off unless the passkey origin is this machine, or Quoin:TestFriend is true.
/// Quoin:TestFriend=false turns it off even on localhost.
/// </summary>
public static class TestFriend
{
    /// <summary>The note shown beside the test friend's public id.</summary>
    public const string Note = "Test friend";

    private static string _publicId = "";

    /// <summary>
    /// Whether the test friend routes should answer. An explicit false wins, then an explicit true, then a localhost origin.
    /// </summary>
    /// <param name="configuration">Host configuration. Reads Quoin:TestFriend and Quoin:PasskeyOrigin.</param>
    /// <returns>True when the shortcut is allowed to answer.</returns>
    public static bool Enabled(IConfiguration configuration)
    {
        var flag = configuration["Quoin:TestFriend"];
        if (string.Equals(flag, "false", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        if (string.Equals(flag, "true", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        var origin = configuration["Quoin:PasskeyOrigin"] ?? "";
        // Default on only for a cabin served from this machine.
        return origin.Contains("localhost", StringComparison.OrdinalIgnoreCase)
            || origin.Contains("127.0.0.1", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// True after <see cref="Ensure"/> has a 16-character id to give out.
    /// </summary>
    public static bool Ready => _publicId.Length == 16;

    /// <summary>
    /// True when the dashed or bare id is this cabin's test friend.
    /// </summary>
    /// <param name="publicId">A dashed or bare public id from a letter.</param>
    /// <returns>True when the id parses and matches the test friend created by <see cref="Ensure"/>.</returns>
    public static bool IsMatch(string publicId)
    {
        return _publicId.Length > 0 && PublicId.TryBare(publicId, out var bare) && bare == _publicId;
    }

    /// <summary>
    /// Create the test friend's identity on first use. The owner hash is fixed so a restarted process finds the same row.
    /// </summary>
    /// <param name="identities">The identity store that holds the test friend's public keys.</param>
    /// <remarks>
    /// The owner hash is SHA-256 of a fixed label, not a desk cookie. Fresh keys are generated only when that row is missing.
    /// </remarks>
    public static void Ensure(IdentityStore identities)
    {
        var owner = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("quoin-test-friend"))).ToLowerInvariant();
        var existing = identities.FindByOwner(owner);
        if (existing is not null)
        {
            _publicId = existing.PublicId;
            return;
        }

        using var enc = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        using var sign = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        identities.Put(owner, enc.PublicKey.ExportSubjectPublicKeyInfo(), sign.ExportSubjectPublicKeyInfo());
        _publicId = identities.FindByOwner(owner)?.PublicId ?? "";
    }

    /// <summary>
    /// JSON for the test-friend route: the dashed public id and the fixed note.
    /// </summary>
    /// <returns>JSON with publicId and note. Call only after <see cref="Ready"/> is true.</returns>
    public static string Body()
    {
        var sb = new StringBuilder();
        sb.Append("{\"publicId\":");
        DocumentJson.AppendQuoted(sb, PublicId.Format(_publicId));
        sb.Append(",\"note\":");
        DocumentJson.AppendQuoted(sb, Note);
        sb.Append('}');
        return sb.ToString();
    }
}
