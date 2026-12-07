using System.Security.Cryptography;
using System.Text;

namespace Quoin;

/// <summary>
/// The desk cookie is the bearer secret for one library. Rows store only its hash.
/// </summary>
public static class DeskKey
{
    public const string CookieName = "quoin_desk";

    /// <summary>
    /// A new cookie: 32 random bytes, unpadded base64url, which is 43 characters.
    /// </summary>
    public static string Create()
    {
        return Base64Url(RandomNumberGenerator.GetBytes(32));
    }

    /// <summary>
    /// SHA-256 of the cookie as lowercase hex. This is the owner key written on each row.
    /// </summary>
    public static string Hash(string cookieValue)
    {
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(cookieValue));
        return Convert.ToHexString(digest).ToLowerInvariant();
    }

    /// <summary>
    /// True when the value has the shape of a desk cookie. A missing or garbage
    /// cookie fails here, before any database lookup.
    /// </summary>
    public static bool LooksLikeKey(string value)
    {
        if (value.Length != 43)
        {
            return false;
        }

        foreach (var c in value)
        {
            var ok = c is >= 'A' and <= 'Z'
                or >= 'a' and <= 'z'
                or >= '0' and <= '9'
                or '-' or '_';
            if (!ok)
            {
                return false;
            }
        }

        try
        {
            return Base64UrlDecode(value).Length == 32;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    /// <summary>
    /// Cookie flags for the desk. HttpOnly and lax so script and other sites
    /// cannot read it. Secure follows the request: local HTTP may omit it, HTTPS always sets it.
    /// </summary>
    public static CookieOptions CookieOptions(HttpRequest request)
    {
        return new CookieOptions
        {
            HttpOnly = true,
            // Local HTTP may omit Secure. HTTPS always sets it.
            Secure = request.IsHttps,
            SameSite = SameSiteMode.Lax,
            Path = "/",
            MaxAge = TimeSpan.FromDays(400),
            IsEssential = true
        };
    }

    /// <summary>
    /// Unpadded base64url for a freshly created cookie.
    /// </summary>
    private static string Base64Url(byte[] bytes)
    {
        return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    /// <summary>
    /// Decode a cookie candidate. <see cref="LooksLikeKey"/> checks the length after this.
    /// </summary>
    private static byte[] Base64UrlDecode(string value)
    {
        var padded = value.Replace('-', '+').Replace('_', '/');
        padded += (padded.Length % 4) switch
        {
            2 => "==",
            3 => "=",
            _ => ""
        };
        return Convert.FromBase64String(padded);
    }
}
