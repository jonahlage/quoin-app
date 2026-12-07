using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Quoin.Tests;

public sealed partial class ShellTests
{
    [Fact]
    public async Task Sign_out_drops_the_browser_cookies_and_keeps_the_passkey_and_drafts()
    {
        var cookie = DeskKey.Create();
        var session = DeskKey.Create();
        var owner = DeskKey.Hash(cookie);
        var credentials = _factory.Services.GetRequiredService<CredentialStore>();
        var drafts = _factory.Services.GetRequiredService<DraftStore>();
        Assert.True(credentials.Attach(owner, [1, 2, 3, 4], [5, 6, 7], 1));
        var draft = drafts.Insert(owner, TestVault.OpaqueDraft());

        using var client = CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/sessions/sign-out");
        request.Headers.Add("X-Quoin-Request", "1");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie + "; " + CredentialStore.SessionCookieName + "=" + session);
        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var setCookies = string.Join("\n", response.Headers.GetValues("Set-Cookie"));
        AssertExpired(setCookies, DeskKey.CookieName);
        AssertExpired(setCookies, CredentialStore.SessionCookieName);
        Assert.True(credentials.HasOwner(owner));
        Assert.Contains(drafts.List(owner), row => row.Id == draft.Id);

        using var bare = new HttpRequestMessage(HttpMethod.Post, "/sessions/sign-out");
        var rejected = await client.SendAsync(bare);
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.False(rejected.Headers.Contains("Set-Cookie"));
    }

    private static void AssertExpired(string setCookies, string name)
    {
        Assert.Contains(name + "=", setCookies, StringComparison.Ordinal);
        var line = setCookies.Split('\n').First(item => item.StartsWith(name + "=", StringComparison.Ordinal));
        Assert.Contains("expires=", line, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("max-age=3", line, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(name + "=ey", line, StringComparison.Ordinal);
    }
}
