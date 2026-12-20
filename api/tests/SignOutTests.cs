using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Quoin.Tests;

/// <summary>
/// Sign-out HTTP tests. Shares the factory and helpers on the main ShellTests declaration.
/// </summary>
public sealed partial class ShellTests
{
    /// <summary>
    /// Sign-out expires the desk and session cookies and leaves the attached passkey and drafts in place.
    /// A missing request header is a bad request and writes no cookie.
    /// </summary>
    /// <remarks>
    /// Side effects: attaches a credential, inserts a draft, and posts to <c>/sessions/sign-out</c> on the shared factory database.
    /// </remarks>
    [Fact]
    public async Task Sign_out_drops_the_browser_cookies_and_keeps_the_passkey_and_drafts()
    {
        var cookie = DeskKey.Create();
        var session = DeskKey.Create();
        var owner = DeskKey.Hash(cookie);
        var credentials = _factory.Services.GetRequiredService<CredentialStore>();
        var drafts = _factory.Services.GetRequiredService<DraftStore>();
        // Attach a passkey and a draft under the hashed desk so sign-out can prove those rows stay.
        Assert.True(credentials.Attach(owner, [1, 2, 3, 4], [5, 6, 7], 1));
        var draft = drafts.Insert(owner, TestVault.OpaqueDraft());

        using var client = CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/sessions/sign-out");
        request.Headers.Add("X-Quoin-Request", "1");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie + "; " + CredentialStore.SessionCookieName + "=" + session);
        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var setCookies = string.Join("\n", response.Headers.GetValues("Set-Cookie"));
        // Both cookies must be expired. Sign-out is a browser clear, not a delete of the library.
        AssertExpired(setCookies, DeskKey.CookieName);
        AssertExpired(setCookies, CredentialStore.SessionCookieName);
        Assert.True(credentials.HasOwner(owner));
        Assert.Contains(drafts.List(owner), row => row.Id == draft.Id);

        using var bare = new HttpRequestMessage(HttpMethod.Post, "/sessions/sign-out");
        var rejected = await client.SendAsync(bare);
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.False(rejected.Headers.Contains("Set-Cookie"));
    }

    /// <summary>
    /// A Set-Cookie line for <paramref name="name"/> must expire the cookie and must not reissue a live secret.
    /// </summary>
    /// <param name="setCookies">The joined Set-Cookie headers from the sign-out response.</param>
    /// <param name="name">The cookie name that must be expired.</param>
    /// <remarks>
    /// Side effects: fails the test when the cookie is missing, still live, or carries a new secret.
    /// </remarks>
    private static void AssertExpired(string setCookies, string name)
    {
        Assert.Contains(name + "=", setCookies, StringComparison.Ordinal);
        var line = setCookies.Split('\n').First(item => item.StartsWith(name + "=", StringComparison.Ordinal));
        Assert.Contains("expires=", line, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("max-age=3", line, StringComparison.OrdinalIgnoreCase);
        // A live desk cookie is unpadded base64url and often starts with "ey" after encoding; an expired clear must not.
        Assert.DoesNotContain(name + "=ey", line, StringComparison.Ordinal);
    }
}
