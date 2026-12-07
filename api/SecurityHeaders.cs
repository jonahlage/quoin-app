namespace Quoin;

/// <summary>
/// Headers that keep the cabin page on this origin: no framing, no MIME sniffing,
/// and no camera or location permission the page never asks for.
/// </summary>
public static class SecurityHeaders
{
    public const string ContentSecurityPolicy =
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

    public const string PermissionsPolicy = "camera=(), microphone=(), geolocation=()";

    /// <summary>
    /// Write the cabin headers onto a response and drop any cross-origin allow
    /// header a host might have added. The page talks only to its own origin.
    /// </summary>
    public static void Apply(HttpResponse response)
    {
        var headers = response.Headers;
        headers["Content-Security-Policy"] = ContentSecurityPolicy;
        headers["X-Content-Type-Options"] = "nosniff";
        headers["Referrer-Policy"] = "no-referrer";
        headers["Permissions-Policy"] = PermissionsPolicy;
        headers["Cross-Origin-Opener-Policy"] = "same-origin";
        headers.Remove("Access-Control-Allow-Origin");
    }
}
