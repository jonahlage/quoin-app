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
    public const string Note = "Test friend";

    private static string _publicId = "";

    /// <summary>
    /// Whether the test friend routes should answer. An explicit false wins, then an explicit true, then a localhost origin.
    /// </summary>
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
    public static bool IsMatch(string publicId)
    {
        return _publicId.Length > 0 && PublicId.TryBare(publicId, out var bare) && bare == _publicId;
    }

    /// <summary>
    /// Create the test friend's identity on first use. The owner hash is fixed so a restarted process finds the same row.
    /// </summary>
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
