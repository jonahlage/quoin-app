using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Quoin.Tests;

public sealed partial class ShellTests
{
    [Fact]
    public async Task The_test_friend_stays_off_until_the_cabin_is_on_this_machine()
    {
        using var closed = CreateClient();
        var hidden = await closed.GetAsync("/test-friend");
        Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode);
    }

    [Fact]
    public async Task A_scroll_sent_to_the_test_friend_comes_back_to_the_sender()
    {
        using var factory = new LocalCabinFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false });
        var named = await client.GetAsync("/test-friend");
        Assert.Equal(HttpStatusCode.OK, named.StatusCode);
        using var namedJson = JsonDocument.Parse(await named.Content.ReadAsStringAsync());
        var friendId = namedJson.RootElement.GetProperty("publicId").GetString();
        Assert.Equal("Test friend", namedJson.RootElement.GetProperty("note").GetString());
        Assert.False(string.IsNullOrEmpty(friendId));

        using var owner = TestVault.Create();
        var ownerCookie = await Register(client, owner);
        var hash = new string('b', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Read, hash));
        var created = await PostJson(
            client,
            "/letters",
            ownerCookie,
            "{\"toPublicId\":\"" + friendId + "\",\"permission\":\"read\",\"contentHash\":\"" + hash + "\",\"signature\":\"" + BytesCodec.Base64Url(signature) + "\",\"envelope\":{\"v\":1,\"ciphertext\":\"sealed\"}}");
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var listed = await Get(client, "/letters", ownerCookie);
        var listBody = await listed.Content.ReadAsStringAsync();
        Assert.Contains("\"inFlight\":true", listBody, StringComparison.Ordinal);
        Assert.Contains(PublicId.Format(owner.PublicId), listBody, StringComparison.Ordinal);
        Assert.Contains(friendId ?? "", listBody, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_letter_stays_with_one_holder_and_the_server_only_sees_ciphertext()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        var hash = new string('a', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Read, hash));
        var envelope = "{\"v\":1,\"ciphertext\":\"aabb\"}";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"read","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        var createdBody = await created.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(createdBody);
        var id = createdJson.RootElement.GetProperty("id").GetString();
        Assert.False(string.IsNullOrEmpty(id));

        var refused = await PostJson(client, "/letters/" + id, friendCookie, """{"permission":"edit"}""");
        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);

        var rewritten = await PostJson(client, "/letters/" + id, friendCookie, """{"envelope":{"v":1,"ciphertext":"cc"}}""");
        Assert.Equal(HttpStatusCode.Forbidden, rewritten.StatusCode);

        var sideways = await PostJson(client, "/letters/" + id, friendCookie, """{"holderPublicId":"0123456789abcdef"}""");
        Assert.Equal(HttpStatusCode.Forbidden, sideways.StatusCode);

        var returned = await PostJson(client, "/letters/" + id, friendCookie, $$"""{"holderPublicId":"{{owner.PublicId}}"}""");
        Assert.Equal(HttpStatusCode.OK, returned.StatusCode);

        var whileAway = await PostJson(client, "/letters/" + id, friendCookie, """{"envelope":{"v":1}}""");
        Assert.Equal(HttpStatusCode.Forbidden, whileAway.StatusCode);

        var blob = Encoding.UTF8.GetBytes("ciphertext-not-a-name");
        var saved = await PutJson(client, "/friends", ownerCookie, "{\"ciphertext\":\"" + BytesCodec.Base64Url(blob) + "\"}");
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var listed = await Get(client, "/friends", ownerCookie);
        var friendsBody = await listed.Content.ReadAsStringAsync();
        Assert.Contains(BytesCodec.Base64Url(blob), friendsBody, StringComparison.Ordinal);
        Assert.DoesNotContain("Ada", friendsBody, StringComparison.Ordinal);

        var backup = await PutJson(client, "/identity/backup", ownerCookie, "{\"ciphertext\":\"" + BytesCodec.Base64Url(blob) + "\"}");
        Assert.Equal(HttpStatusCode.OK, backup.StatusCode);
    }

    [Fact]
    public async Task Add_to_it_keeps_the_original_and_stores_a_signed_section()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        var hash = new string('c', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Append, hash));
        var envelope = "{\"v\":1,\"ciphertext\":\"original\"}";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"append","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();
        var sectionHash = new string('d', 64);
        var sectionSig = Sign(friend, MailStore.SectionBytes(friend.PublicId, sectionHash));
        var added = await PostJson(client, "/letters/" + id, friendCookie, $$"""
            {"holderPublicId":"{{PublicId.Format(owner.PublicId)}}","sections":[{"authorPublicId":"{{friend.PublicId}}","sectionHash":"{{sectionHash}}","signature":"{{BytesCodec.Base64Url(sectionSig)}}","ciphertext":"sealed-addition"}]}
            """);
        Assert.Equal(HttpStatusCode.OK, added.StatusCode);

        var rewritten = await PostJson(client, "/letters/" + id, ownerCookie, "{\"envelope\":{\"v\":1,\"ciphertext\":\"changed\"}}");
        Assert.Equal(HttpStatusCode.Forbidden, rewritten.StatusCode);

        var listed = await Get(client, "/letters", ownerCookie);
        var body = await listed.Content.ReadAsStringAsync();
        Assert.Contains(friend.PublicId, body, StringComparison.Ordinal);
        Assert.Contains("sealed-addition", body, StringComparison.Ordinal);
        Assert.Contains("original", body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_scroll_goes_to_a_friend_and_comes_back_with_their_addition()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        var hash = new string('e', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Append, hash));
        var envelope = "{\"v\":1,\"ciphertext\":\"round-trip\"}";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"append","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();

        var arrived = await PostJson(client, "/letters/" + id + "/receive", friendCookie, "{}");
        Assert.Equal(HttpStatusCode.OK, arrived.StatusCode);

        var sectionHash = new string('f', 64);
        var sectionSig = Sign(friend, MailStore.SectionBytes(friend.PublicId, sectionHash));
        var returned = await PostJson(client, "/letters/" + id, friendCookie, $$"""
            {"holderPublicId":"{{owner.PublicId}}","sections":[{"authorPublicId":"{{friend.PublicId}}","sectionHash":"{{sectionHash}}","signature":"{{BytesCodec.Base64Url(sectionSig)}}","ciphertext":"note-from-friend"}]}
            """);
        Assert.Equal(HttpStatusCode.OK, returned.StatusCode);

        var home = await PostJson(client, "/letters/" + id + "/receive", ownerCookie, "{}");
        Assert.Equal(HttpStatusCode.OK, home.StatusCode);

        var listed = await Get(client, "/letters", ownerCookie);
        var body = await listed.Content.ReadAsStringAsync();
        Assert.Contains(friend.PublicId, body, StringComparison.Ordinal);
        Assert.Contains("note-from-friend", body, StringComparison.Ordinal);
        Assert.Contains("round-trip", body, StringComparison.Ordinal);
        Assert.Contains("\"inFlight\":false", body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Add_only_rounds_stay_immutable_across_several_exchanges()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var stranger = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        await Register(client, stranger);
        var hash = new string('a', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Append, hash));
        var envelope = "{\"v\":1,\"ciphertext\":\"original-scroll\"}";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"append","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();

        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id + "/receive", friendCookie, "{}")).StatusCode);
        var forged = Section(owner, "forged-by-owner");
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, friendCookie, Pass(owner.PublicId, hash, forged))).StatusCode);
        var first = Section(friend, "friend-round-1");
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id, friendCookie, Pass(owner.PublicId, hash, first))).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id + "/receive", ownerCookie, "{}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, ownerCookie, "{\"envelope\":{\"v\":1,\"ciphertext\":\"rewritten\"}}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, ownerCookie, Pass(friend.PublicId, hash, Rewritten(first)))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, ownerCookie, $$"""{"holderPublicId":"{{stranger.PublicId}}"}""")).StatusCode);

        var second = Section(owner, "owner-round-2");
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id, ownerCookie, Pass(friend.PublicId, hash, first, second))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id + "/receive", friendCookie, "{}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, friendCookie, Pass(owner.PublicId, hash, second))).StatusCode);

        var third = Section(friend, "friend-round-3");
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id, friendCookie, Pass(owner.PublicId, hash, first, second, third))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id + "/receive", ownerCookie, "{}")).StatusCode);

        var listed = await Get(client, "/letters", ownerCookie);
        var body = await listed.Content.ReadAsStringAsync();
        var originalAt = body.IndexOf("original-scroll", StringComparison.Ordinal);
        var firstAt = body.IndexOf("friend-round-1", StringComparison.Ordinal);
        var secondAt = body.IndexOf("owner-round-2", StringComparison.Ordinal);
        var thirdAt = body.IndexOf("friend-round-3", StringComparison.Ordinal);
        Assert.True(originalAt >= 0 && firstAt > originalAt && secondAt > firstAt && thirdAt > secondAt);
        Assert.Contains("\"inFlight\":false", body, StringComparison.Ordinal);
        Assert.Contains(friend.PublicId, body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_new_key_keeps_the_old_signature_and_the_public_id_still_resolves()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var next = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        var hash = new string('b', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Append, hash));
        var envelope = "{\"v\":1,\"ciphertext\":\"original-scroll\"}";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"append","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();

        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id + "/receive", friendCookie, "{}")).StatusCode);
        var first = Section(friend, "friend-round-1");
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id, friendCookie, Pass(owner.PublicId, hash, first))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id + "/receive", ownerCookie, "{}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, ownerCookie, "{\"envelope\":{\"v\":1,\"ciphertext\":\"rewritten\"}}")).StatusCode);

        var rekey = await PostJson(client, "/letters/" + id + "/rekey", ownerCookie,
            "{\"envelope\":{\"v\":1,\"ciphertext\":\"rekeyed\"},\"sectionCiphertexts\":[\"friend-round-1\"]}");
        Assert.Equal(HttpStatusCode.OK, rekey.StatusCode);

        var second = Section(owner, "owner-round-2");
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id, ownerCookie, Pass(friend.PublicId, hash, first, second))).StatusCode);
        var replaced = await PostJson(client, "/identity/replace", ownerCookie, next.RegisterJson());
        Assert.Equal(HttpStatusCode.OK, replaced.StatusCode);

        var keys = await Get(client, "/keys/" + PublicId.Format(owner.PublicId), ownerCookie);
        var keysBody = await keys.Content.ReadAsStringAsync();
        Assert.Contains(PublicId.Format(next.PublicId), keysBody, StringComparison.Ordinal);

        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id + "/receive", friendCookie, "{}")).StatusCode);
        var third = Section(friend, "friend-round-3");
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id, friendCookie, Pass(owner.PublicId, hash, first, second, third))).StatusCode);

        var listed = await Get(client, "/letters", ownerCookie);
        var body = await listed.Content.ReadAsStringAsync();
        Assert.Contains("rekeyed", body, StringComparison.Ordinal);
        Assert.Contains("owner-round-2", body, StringComparison.Ordinal);
        Assert.Contains("friend-round-3", body, StringComparison.Ordinal);
        Assert.Contains(PublicId.Format(next.PublicId), body, StringComparison.Ordinal);
    }

    private static string Section(TestVault.Material author, string ciphertext)
    {
        var sectionHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(ciphertext))).ToLowerInvariant();
        var sectionSig = Sign(author, MailStore.SectionBytes(author.PublicId, sectionHash));
        return $$"""{"authorPublicId":"{{author.PublicId}}","sectionHash":"{{sectionHash}}","signature":"{{BytesCodec.Base64Url(sectionSig)}}","ciphertext":"{{ciphertext}}"}""";
    }

    private static string Rewritten(string section)
    {
        return section.Replace("friend-round-1", "tampered-round", StringComparison.Ordinal);
    }

    private static string Pass(string holder, string hash, params string[] sections)
    {
        return "{\"holderPublicId\":\"" + holder + "\",\"contentHash\":\"" + hash + "\",\"sections\":[" + string.Join(',', sections) + "]}";
    }

    private static byte[] Sign(TestVault.Material material, byte[] data)
    {
        return material.Sign.SignData(data, HashAlgorithmName.SHA256);
    }

    private async Task<string> Register(HttpClient client, TestVault.Material material)
    {
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        using var register = new HttpRequestMessage(HttpMethod.Put, "/identity");
        register.Headers.Add("X-Quoin-Request", "1");
        register.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        register.Content = new StringContent(material.RegisterJson(), Encoding.UTF8, "application/json");
        var response = await client.SendAsync(register);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return cookie;
    }

    private static async Task<HttpResponseMessage> PostJson(HttpClient client, string path, string cookie, string json)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path);
        request.Headers.Add("X-Quoin-Request", "1");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        return await client.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> PutJson(HttpClient client, string path, string cookie, string json)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, path);
        request.Headers.Add("X-Quoin-Request", "1");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        return await client.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> Get(HttpClient client, string path, string cookie)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Add("X-Quoin-Request", "1");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        return await client.SendAsync(request);
    }
}
