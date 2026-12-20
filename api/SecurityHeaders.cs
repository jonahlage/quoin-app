namespace Quoin;

/// <summary>
/// Headers that keep the cabin page on this origin: no framing, no MIME sniffing,
/// and no camera or location permission the page never asks for.
/// </summary>
public static class SecurityHeaders
{
    /// <summary>
    /// Content-Security-Policy for the cabin. Scripts, styles, and connections stay on this origin.
    /// Images may also be data or blob URLs. Framing and plugins are refused.
    /// </summary>
    public const string ContentSecurityPolicy =
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

    /// <summary>Permissions-Policy that turns off camera, microphone, and geolocation.</summary>
    public const string PermissionsPolicy = "camera=(), microphone=(), geolocation=()";

    /// <summary>
    /// Write the cabin headers onto a response and drop any cross-origin allow
    /// header a host might have added. The page talks only to its own origin.
    /// </summary>
    /// <param name="response">The response whose headers are rewritten. Existing values for these names are replaced.</param>
    /// <remarks>
    /// Called twice per request: once before the rest of the pipeline, and again
    /// when the response starts, so a later writer cannot leave a looser header.
    /// </remarks>
    public static void Apply(HttpResponse response)
    {
        var headers = response.Headers;
        headers["Content-Security-Policy"] = ContentSecurityPolicy;
        headers["X-Content-Type-Options"] = "nosniff";
        headers["Referrer-Policy"] = "no-referrer";
        headers["Permissions-Policy"] = PermissionsPolicy;
        headers["Cross-Origin-Opener-Policy"] = "same-origin";
        // A host or proxy may have allowed another origin. The cabin does not.
        headers.Remove("Access-Control-Allow-Origin");
    }
}
