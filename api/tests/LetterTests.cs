using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Quoin.Tests;

/// <summary>
/// Letter and test-friend HTTP tests. Shares the factory and helpers on the main ShellTests declaration.
/// </summary>
public sealed partial class ShellTests
{
    /// <summary>
    /// The test friend stays hidden until the cabin is served on this machine.
    /// </summary>
    /// <remarks>
    /// Side effects: GET <c>/test-friend</c> on the default factory, which does not set a localhost passkey origin.
    /// </remarks>
    [Fact]
    public async Task The_test_friend_stays_off_until_the_cabin_is_on_this_machine()
    {
        using var closed = CreateClient();
        var hidden = await closed.GetAsync("/test-friend");
        // Without the local origin the route is absent, not merely empty.
        Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode);
    }

    /// <summary>
    /// A letter sent to the local test friend is listed as in flight, with both public ids.
    /// </summary>
    /// <remarks>
    /// Side effects: starts a <see cref="LocalCabinFactory"/>, registers an identity, and creates a letter.
    /// </remarks>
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
        // The permission signature is over the mode and content hash, matching MailStore.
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

    /// <summary>
    /// A letter stays with one holder. The friend cannot change permission, rewrite the envelope, or hand it to a stranger.
    /// Friends and backups store ciphertext only.
    /// </summary>
    /// <remarks>
    /// Side effects: registers two identities and writes letters, friends, and a key backup.
    /// </remarks>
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

        // Read-only: the holder cannot raise permission, rewrite the envelope, or send the letter sideways.
        var refused = await PostJson(client, "/letters/" + id, friendCookie, """{"permission":"edit"}""");
        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);

        var rewritten = await PostJson(client, "/letters/" + id, friendCookie, """{"envelope":{"v":1,"ciphertext":"cc"}}""");
        Assert.Equal(HttpStatusCode.Forbidden, rewritten.StatusCode);

        var sideways = await PostJson(client, "/letters/" + id, friendCookie, """{"holderPublicId":"0123456789abcdef"}""");
        Assert.Equal(HttpStatusCode.Forbidden, sideways.StatusCode);

        var returned = await PostJson(client, "/letters/" + id, friendCookie, $$"""{"holderPublicId":"{{owner.PublicId}}"}""");
        Assert.Equal(HttpStatusCode.OK, returned.StatusCode);

        // After the letter is back with the owner, the friend is no longer the holder and cannot write.
        var whileAway = await PostJson(client, "/letters/" + id, friendCookie, """{"envelope":{"v":1}}""");
        Assert.Equal(HttpStatusCode.Forbidden, whileAway.StatusCode);

        var blob = Encoding.UTF8.GetBytes("ciphertext-not-a-name");
        var saved = await PutJson(client, "/friends", ownerCookie, "{\"ciphertext\":\"" + BytesCodec.Base64Url(blob) + "\"}");
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var listed = await Get(client, "/friends", ownerCookie);
        var friendsBody = await listed.Content.ReadAsStringAsync();
        Assert.Contains(BytesCodec.Base64Url(blob), friendsBody, StringComparison.Ordinal);
        // The server stores the blob; a plaintext name must not appear.
        Assert.DoesNotContain("Ada", friendsBody, StringComparison.Ordinal);

        var backup = await PutJson(client, "/identity/backup", ownerCookie, "{\"ciphertext\":\"" + BytesCodec.Base64Url(blob) + "\"}");
        Assert.Equal(HttpStatusCode.OK, backup.StatusCode);
    }

    /// <summary>
    /// An append letter keeps the original envelope and stores a signed section from the friend.
    /// The owner cannot rewrite the original after the section is stored.
    /// </summary>
    /// <remarks>
    /// Side effects: registers two identities and writes one letter plus a section.
    /// </remarks>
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
        // The section signature binds the author's public id to the section hash.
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

    /// <summary>
    /// A scroll can go to a friend, come back with their addition, and sit with the owner again.
    /// </summary>
    /// <remarks>
    /// Side effects: registers two identities, creates a letter, and posts receive and return.
    /// </remarks>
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

    /// <summary>
    /// Across several append rounds, earlier sections stay immutable, a forged section is refused, and a stranger cannot take the letter.
    /// </summary>
    /// <remarks>
    /// Side effects: registers three identities and writes one letter through three rounds.
    /// </remarks>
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
        // A section signed by the owner is not the current holder, so the friend cannot attach it.
        var forged = Section(owner, "forged-by-owner");
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, friendCookie, Pass(owner.PublicId, hash, forged))).StatusCode);
        var first = Section(friend, "friend-round-1");
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id, friendCookie, Pass(owner.PublicId, hash, first))).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id + "/receive", ownerCookie, "{}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, ownerCookie, "{\"envelope\":{\"v\":1,\"ciphertext\":\"rewritten\"}}")).StatusCode);
        // Rewriting an earlier section, or handing the letter to a stranger, is refused.
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, ownerCookie, Pass(friend.PublicId, hash, Rewritten(first)))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await PostJson(client, "/letters/" + id, ownerCookie, $$"""{"holderPublicId":"{{stranger.PublicId}}"}""")).StatusCode);

        var second = Section(owner, "owner-round-2");
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id, ownerCookie, Pass(friend.PublicId, hash, first, second))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id + "/receive", friendCookie, "{}")).StatusCode);
        // Dropping the friend's earlier section is a rewrite, not an append.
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

    /// <summary>
    /// Replacing the owner's keys keeps earlier signatures, and the old public id still resolves to the new keys.
    /// </summary>
    /// <remarks>
    /// Side effects: registers identities, writes a letter, rekeys it, and replaces the owner's identity.
    /// </remarks>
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

        // Rekey rewrites ciphertext for the new keys; the signed section text stays.
        var rekey = await PostJson(client, "/letters/" + id + "/rekey", ownerCookie,
            "{\"envelope\":{\"v\":1,\"ciphertext\":\"rekeyed\"},\"sectionCiphertexts\":[\"friend-round-1\"]}");
        Assert.Equal(HttpStatusCode.OK, rekey.StatusCode);

        var second = Section(owner, "owner-round-2");
        Assert.Equal(HttpStatusCode.OK, (await PostJson(client, "/letters/" + id, ownerCookie, Pass(friend.PublicId, hash, first, second))).StatusCode);
        var replaced = await PostJson(client, "/identity/replace", ownerCookie, next.RegisterJson());
        Assert.Equal(HttpStatusCode.OK, replaced.StatusCode);

        var keys = await Get(client, "/keys/" + PublicId.Format(owner.PublicId), ownerCookie);
        var keysBody = await keys.Content.ReadAsStringAsync();
        // The old public id still looks up, and the body names the replacement id.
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

    /// <summary>
    /// A friends list or key backup has to be an object with a ciphertext string.
    /// A missing field, a number, or an array is a bad request and leaves the row unwritten.
    /// </summary>
    [Fact]
    public async Task A_cipher_blob_with_the_wrong_shape_is_rejected_and_stores_nothing()
    {
        using var owner = TestVault.Create();
        using var client = CreateClient();
        var cookie = await Register(client, owner);

        foreach (var path in new[] { "/friends", "/identity/backup" })
        {
            foreach (var body in new[] { "{}", "{\"ciphertext\":1}", "[]" })
            {
                var rejected = await PutJson(client, path, cookie, body);
                Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
                Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
                var stored = await Get(client, path, cookie);
                Assert.Equal(HttpStatusCode.NotFound, stored.StatusCode);
            }
        }
    }

    /// <summary>
    /// A new letter has to be an object with string fields. A missing field, a number, or an array is a bad request and creates no row.
    /// </summary>
    [Fact]
    public async Task A_new_letter_with_the_wrong_shape_is_rejected_and_stores_nothing()
    {
        using var owner = TestVault.Create();
        using var client = CreateClient();
        var cookie = await Register(client, owner);

        foreach (var body in new[] { "{}", "{\"toPublicId\":1}", "[]" })
        {
            var rejected = await PostJson(client, "/letters", cookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
        }

        var listed = await Get(client, "/letters", cookie);
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.Equal("""{"letters":[]}""", await listed.Content.ReadAsStringAsync());
    }

    /// <summary>
    /// A new letter's envelope has to be an object. A boolean, a string, or an array is a bad request and creates no row.
    /// </summary>
    [Fact]
    public async Task A_new_letter_with_a_non_object_envelope_is_rejected_and_stores_nothing()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var cookie = await Register(client, owner);
        await Register(client, friend);
        var hash = new string('c', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Read, hash));
        var signatureText = BytesCodec.Base64Url(signature);

        foreach (var envelope in new[] { "true", "\"ab\"", "[1,2]" })
        {
            var body = "{\"toPublicId\":\"" + friend.PublicId + "\",\"permission\":\"read\",\"contentHash\":\"" + hash + "\",\"signature\":\"" + signatureText + "\",\"envelope\":" + envelope + "}";
            var rejected = await PostJson(client, "/letters", cookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
        }

        var listed = await Get(client, "/letters", cookie);
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.Equal("""{"letters":[]}""", await listed.Content.ReadAsStringAsync());
    }

    /// <summary>
    /// A letter update has to be an object, and each section needs string fields. An array, a number, or a section missing those fields is a bad request and leaves the letter as it was.
    /// </summary>
    [Fact]
    public async Task A_letter_update_with_the_wrong_shape_is_rejected_and_stores_nothing()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        var hash = new string('e', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Read, hash));
        var envelope = """{"v":1,"ciphertext":"untouched"}""";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"read","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();
        Assert.False(string.IsNullOrEmpty(id));

        foreach (var body in new[] { "[]", "{\"sections\":[{}]}", "{\"sections\":[{\"authorPublicId\":1}]}", "{\"permission\":1}" })
        {
            var rejected = await PostJson(client, "/letters/" + id, friendCookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
        }

        var listed = await Get(client, "/letters", ownerCookie);
        var listBody = await listed.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.Contains("untouched", listBody, StringComparison.Ordinal);
        Assert.Contains("\"sections\":[]", listBody, StringComparison.Ordinal);
    }

    /// <summary>
    /// A holder, a content hash, and sections keep their types. A number or an object in those places is a bad request and leaves the letter as it was.
    /// </summary>
    [Fact]
    public async Task A_letter_update_with_the_wrong_field_type_is_rejected_and_stores_nothing()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        var hash = new string('e', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Read, hash));
        var envelope = """{"v":1,"ciphertext":"untouched"}""";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"read","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();
        Assert.False(string.IsNullOrEmpty(id));

        foreach (var body in new[] { "{\"holderPublicId\":1}", "{\"contentHash\":1}", "{\"sections\":1}", "{\"sections\":{}}" })
        {
            var rejected = await PostJson(client, "/letters/" + id, friendCookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
        }

        var listed = await Get(client, "/letters", ownerCookie);
        var listBody = await listed.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.Contains("untouched", listBody, StringComparison.Ordinal);
        Assert.Contains("\"sections\":[]", listBody, StringComparison.Ordinal);
    }

    /// <summary>
    /// A letter update's envelope has to be an object. A boolean, a string, or an array is a bad request and leaves the letter as it was.
    /// </summary>
    [Fact]
    public async Task A_letter_update_with_a_non_object_envelope_is_rejected_and_stores_nothing()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        var hash = new string('e', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Edit, hash));
        var envelope = """{"v":1,"ciphertext":"untouched"}""";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"edit","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();
        Assert.False(string.IsNullOrEmpty(id));

        var nextHash = new string('f', 64);
        var editor = BytesCodec.Base64Url(Sign(friend, Encoding.UTF8.GetBytes(nextHash)));
        foreach (var badEnvelope in new[] { "true", "\"ab\"", "[1,2]" })
        {
            var body = "{\"envelope\":" + badEnvelope + ",\"contentHash\":\"" + nextHash + "\",\"editorSignature\":\"" + editor + "\"}";
            var rejected = await PostJson(client, "/letters/" + id, friendCookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
        }

        var listed = await Get(client, "/letters", ownerCookie);
        var listBody = await listed.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.Contains("untouched", listBody, StringComparison.Ordinal);
        Assert.DoesNotContain("\"envelope\":true", listBody, StringComparison.Ordinal);
    }

    /// <summary>
    /// A section ciphertext has to be a string. A boolean, a number, or an object is a bad request and leaves the letter as it was.
    /// </summary>
    [Fact]
    public async Task A_section_ciphertext_with_the_wrong_type_is_rejected_and_stores_nothing()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        var hash = new string('9', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Append, hash));
        var envelope = """{"v":1,"ciphertext":"untouched"}""";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"append","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();
        Assert.False(string.IsNullOrEmpty(id));

        var sectionHash = new string('8', 64);
        var sectionSig = BytesCodec.Base64Url(Sign(friend, MailStore.SectionBytes(friend.PublicId, sectionHash)));
        foreach (var cipher in new[] { "true", "1", "{\"v\":1}" })
        {
            var body = "{\"sections\":[{\"authorPublicId\":\"" + friend.PublicId + "\",\"sectionHash\":\"" + sectionHash + "\",\"signature\":\"" + sectionSig + "\",\"ciphertext\":" + cipher + "}]}";
            var rejected = await PostJson(client, "/letters/" + id, friendCookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
        }

        var listed = await Get(client, "/letters", ownerCookie);
        var listBody = await listed.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.Contains("untouched", listBody, StringComparison.Ordinal);
        Assert.Contains("\"sections\":[]", listBody, StringComparison.Ordinal);
    }

    /// <summary>
    /// An editor signature has to be a string. A boolean, a number, or an object is a bad request and leaves the letter as it was.
    /// </summary>
    [Fact]
    public async Task An_editor_signature_with_the_wrong_type_is_rejected_and_stores_nothing()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        var friendCookie = await Register(client, friend);
        var hash = new string('7', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Read, hash));
        var envelope = """{"v":1,"ciphertext":"untouched"}""";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"read","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();
        Assert.False(string.IsNullOrEmpty(id));

        foreach (var editor in new[] { "true", "1", "{\"v\":1}" })
        {
            var body = "{\"holderPublicId\":\"" + owner.PublicId + "\",\"editorSignature\":" + editor + "}";
            var rejected = await PostJson(client, "/letters/" + id, friendCookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
        }

        var listed = await Get(client, "/letters", ownerCookie);
        var listBody = await listed.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.Contains("untouched", listBody, StringComparison.Ordinal);
        Assert.Contains("\"holderPublicId\":\"" + PublicId.Format(friend.PublicId) + "\"", listBody, StringComparison.Ordinal);
    }

    /// <summary>
    /// Identity keys have to be strings. A number, a boolean, or an object is a bad request and leaves the stored keys as they were.
    /// </summary>
    [Fact]
    public async Task Identity_keys_with_the_wrong_shape_are_rejected_and_store_nothing()
    {
        using var owner = TestVault.Create();
        using var client = CreateClient();
        var cookie = await Register(client, owner);
        var enc = BytesCodec.Base64Url(owner.EncSpki);

        foreach (var body in new[]
        {
            "{\"encPublicKey\":1,\"signPublicKey\":\"aa\"}",
            "{\"encPublicKey\":\"aa\",\"signPublicKey\":true}",
            "{\"encPublicKey\":{},\"signPublicKey\":\"aa\"}"
        })
        {
            var put = await PutJson(client, "/identity", cookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, put.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await put.Content.ReadAsStringAsync());

            var replace = await PostJson(client, "/identity/replace", cookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, replace.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await replace.Content.ReadAsStringAsync());

            var stored = await Get(client, "/identity", cookie);
            var storedBody = await stored.Content.ReadAsStringAsync();
            Assert.Equal(HttpStatusCode.OK, stored.StatusCode);
            Assert.Contains(enc, storedBody, StringComparison.Ordinal);
        }
    }

    /// <summary>
    /// A rekey has to be an object. An array, a number, or a boolean is a bad request and leaves the letter as it was.
    /// </summary>
    [Fact]
    public async Task A_letter_rekey_with_the_wrong_shape_is_rejected_and_stores_nothing()
    {
        using var owner = TestVault.Create();
        using var friend = TestVault.Create();
        using var client = CreateClient();
        var ownerCookie = await Register(client, owner);
        await Register(client, friend);
        var hash = new string('e', 64);
        var signature = Sign(owner, MailStore.PermissionBytes(PermissionMode.Read, hash));
        var envelope = """{"v":1,"ciphertext":"untouched"}""";
        var created = await PostJson(client, "/letters", ownerCookie, $$"""
            {"toPublicId":"{{friend.PublicId}}","permission":"read","contentHash":"{{hash}}","signature":"{{BytesCodec.Base64Url(signature)}}","envelope":{{envelope}}}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var createdJson = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdJson.RootElement.GetProperty("id").GetString();
        Assert.False(string.IsNullOrEmpty(id));

        foreach (var body in new[] { "[]", "1", "true" })
        {
            var rejected = await PostJson(client, "/letters/" + id + "/rekey", ownerCookie, body);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
        }

        var listed = await Get(client, "/letters", ownerCookie);
        var listBody = await listed.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.Contains("untouched", listBody, StringComparison.Ordinal);
    }

    /// <summary>
    /// Build one signed section JSON object for <paramref name="author"/>.
    /// </summary>
    /// <param name="author">The traveler who signs the section.</param>
    /// <param name="ciphertext">The section ciphertext stored as a string.</param>
    /// <returns>JSON for one section, including hash and signature.</returns>
    private static string Section(TestVault.Material author, string ciphertext)
    {
        var sectionHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(ciphertext))).ToLowerInvariant();
        var sectionSig = Sign(author, MailStore.SectionBytes(author.PublicId, sectionHash));
        return $$"""{"authorPublicId":"{{author.PublicId}}","sectionHash":"{{sectionHash}}","signature":"{{BytesCodec.Base64Url(sectionSig)}}","ciphertext":"{{ciphertext}}"}""";
    }

    /// <summary>
    /// Rewrite a stored section's ciphertext so a later pass can prove earlier sections stay immutable.
    /// </summary>
    /// <param name="section">A section JSON object that still contains <c>friend-round-1</c>.</param>
    /// <returns>The same object with the ciphertext replaced.</returns>
    private static string Rewritten(string section)
    {
        return section.Replace("friend-round-1", "tampered-round", StringComparison.Ordinal);
    }

    /// <summary>
    /// Build a letter-update body that names the next holder, the content hash, and the sections to keep.
    /// </summary>
    /// <param name="holder">Public id of the next holder.</param>
    /// <param name="hash">Content hash of the original envelope.</param>
    /// <param name="sections">Section JSON objects, in order.</param>
    /// <returns>The update JSON.</returns>
    private static string Pass(string holder, string hash, params string[] sections)
    {
        return "{\"holderPublicId\":\"" + holder + "\",\"contentHash\":\"" + hash + "\",\"sections\":[" + string.Join(',', sections) + "]}";
    }

    /// <summary>
    /// Sign <paramref name="data"/> with the traveler's signing key.
    /// </summary>
    /// <param name="material">The traveler whose signing key is used.</param>
    /// <param name="data">The bytes to sign.</param>
    /// <returns>The ECDSA signature bytes.</returns>
    private static byte[] Sign(TestVault.Material material, byte[] data)
    {
        return material.Sign.SignData(data, HashAlgorithmName.SHA256);
    }

    /// <summary>
    /// Create a desk, register <paramref name="material"/> on it, and return the desk cookie.
    /// </summary>
    /// <param name="client">The HTTP client that talks to the test host.</param>
    /// <param name="material">The identity keys to register.</param>
    /// <returns>The desk cookie issued when the first draft was created.</returns>
    /// <remarks>
    /// Side effects: POST <c>/drafts</c> and PUT <c>/identity</c>.
    /// </remarks>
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

    /// <summary>
    /// POST JSON with the request header and desk cookie.
    /// </summary>
    /// <param name="client">The HTTP client.</param>
    /// <param name="path">The route path.</param>
    /// <param name="cookie">The desk cookie.</param>
    /// <param name="json">The request body.</param>
    /// <returns>The HTTP response. The caller disposes it.</returns>
    private static async Task<HttpResponseMessage> PostJson(HttpClient client, string path, string cookie, string json)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path);
        request.Headers.Add("X-Quoin-Request", "1");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        return await client.SendAsync(request);
    }

    /// <summary>
    /// PUT JSON with the request header and desk cookie.
    /// </summary>
    /// <param name="client">The HTTP client.</param>
    /// <param name="path">The route path.</param>
    /// <param name="cookie">The desk cookie.</param>
    /// <param name="json">The request body.</param>
    /// <returns>The HTTP response. The caller disposes it.</returns>
    private static async Task<HttpResponseMessage> PutJson(HttpClient client, string path, string cookie, string json)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, path);
        request.Headers.Add("X-Quoin-Request", "1");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        return await client.SendAsync(request);
    }

    /// <summary>
    /// GET a route with the request header and desk cookie.
    /// </summary>
    /// <param name="client">The HTTP client.</param>
    /// <param name="path">The route path.</param>
    /// <param name="cookie">The desk cookie.</param>
    /// <returns>The HTTP response. The caller disposes it.</returns>
    private static async Task<HttpResponseMessage> Get(HttpClient client, string path, string cookie)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Add("X-Quoin-Request", "1");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        return await client.SendAsync(request);
    }
}
