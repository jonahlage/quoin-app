using System.Net;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Xunit;

namespace Quoin.Tests;

public sealed partial class ShellTests
{
    [Fact]
    public async Task Rotation_moves_drafts_and_editions_and_forgets_the_raw_keys()
    {
        const string canonical = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Kept"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Kept title","version":1}""";
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var protectedDraft = TestVault.Protect(canonical);
        using var saved = await PutDraft(client, id, cookie, protectedDraft.Envelope);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var sample = TestVault.SealOf(canonical);
        using var sealedResponse = await Seal(client, id, cookie, sample.RequestJson);
        var link = await ReadSeal(sealedResponse);

        using var second = await PostDraftWithCookie(client, cookie);
        var secondId = await ReadId(second);
        SetCreatedAt(DatabasePath, id, "2020-01-01T00:00:00Z");
        SetCreatedAt(DatabasePath, secondId, "2020-01-02T00:00:00Z");

        using var otherClient = CreateClient();
        using var otherCreated = await PostDraft(otherClient);
        var otherCookie = RequireCookie(otherCreated);
        var otherId = await ReadId(otherCreated);

        var store = _factory.Services.GetRequiredService<CredentialStore>();
        var oldHash = DeskKey.Hash(cookie);
        var credentialId = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };
        var publicKey = new byte[] { 9, 9, 9, 9 };
        Assert.True(store.Attach(oldHash, credentialId, publicKey, 4));
        _factory.Services.GetRequiredService<MailStore>().PutBlob("backup", oldHash, "phrase-backup"u8.ToArray());
        Assert.False(store.Attach(DeskKey.Hash(otherCookie), credentialId, publicKey, 0));
        Assert.False(store.Attach(oldHash, [9, 8, 7, 6], publicKey, 0));
        Assert.Null(store.Rotate(credentialId, 4));
        Assert.Null(store.Rotate(credentialId, 3));
        Assert.Equal(0L, CountRows(DatabasePath, "sessions"));
        Assert.Equal(oldHash, ReadOwner(DatabasePath, "drafts", id));
        Assert.Equal(4L, ReadSignCount(DatabasePath, credentialId));

        var rotation = store.Rotate(credentialId, 5);
        Assert.NotNull(rotation);
        Assert.Equal(2, rotation.Drafts.Count);
        Assert.Equal(id, rotation.Drafts[0].Id);
        Assert.Equal(protectedDraft.Envelope, rotation.Drafts[0].Envelope);
        Assert.Equal(canonical, TestVault.OpenDraft(rotation.Drafts[0].Envelope, protectedDraft.Owner));
        Assert.Equal(secondId, rotation.Drafts[1].Id);
        Assert.DoesNotContain("Kept", rotation.Drafts[1].Envelope, StringComparison.Ordinal);
        Assert.True(DeskKey.LooksLikeKey(rotation.OwnerKey));
        Assert.True(DeskKey.LooksLikeKey(rotation.SessionToken));
        Assert.NotEqual(cookie, rotation.OwnerKey);

        var newHash = DeskKey.Hash(rotation.OwnerKey);
        Assert.Equal(newHash, ReadOwner(DatabasePath, "drafts", id));
        Assert.Equal(newHash, ReadOwner(DatabasePath, "drafts", secondId));
        Assert.Equal(newHash, ReadOwner(DatabasePath, "editions", link.EditionId));
        Assert.Equal(newHash, ReadCredentialOwner(DatabasePath, credentialId));
        Assert.Equal(5L, ReadSignCount(DatabasePath, credentialId));
        Assert.Equal(0L, CountHash(DatabasePath, "drafts", oldHash));
        Assert.Equal(0L, CountHash(DatabasePath, "editions", oldHash));
        Assert.Equal(0L, CountHash(DatabasePath, "credentials", oldHash));
        Assert.Equal(0L, CountHash(DatabasePath, "key_backups", oldHash));
        Assert.Equal(1L, CountHash(DatabasePath, "key_backups", newHash));
        Assert.Equal(DeskKey.Hash(otherCookie), ReadOwner(DatabasePath, "drafts", otherId));
        Assert.Equal(1L, CountRows(DatabasePath, "sessions"));
        Assert.Equal(1L, CountRows(DatabasePath, "credentials"));

        var session = ReadSession(DatabasePath);
        Assert.Equal(DeskKey.Hash(rotation.SessionToken), session.TokenHash);
        Assert.NotEqual(rotation.SessionToken, session.TokenHash);
        Assert.NotEqual(rotation.OwnerKey, session.TokenHash);
        Assert.Equal(TimeSpan.FromDays(14), ParseStamp(session.ExpiresAt) - ParseStamp(session.CreatedAt));
        Assert.Equal(32, session.CredentialRowId.Length);

        AssertCookieAbsentFromFiles(DatabasePath, rotation.OwnerKey);
        AssertCookieAbsentFromFiles(DatabasePath, rotation.SessionToken);
        AssertCookieAbsentFromFiles(DatabasePath, cookie);

        using var oldRead = await GetDraft(client, id, cookie);
        Assert.Equal(HttpStatusCode.NotFound, oldRead.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", await oldRead.Content.ReadAsStringAsync());
        using var newRead = await GetDraft(client, id, rotation.OwnerKey);
        Assert.Equal(HttpStatusCode.OK, newRead.StatusCode);
        var newBody = await newRead.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Kept title", newBody, StringComparison.Ordinal);
        Assert.Equal(canonical, TestVault.OpenDraft(JsonDocument.Parse(newBody).RootElement.GetProperty("envelope").GetRawText(), protectedDraft.Owner));

        using var proof = await GetProof(client, link.Token);
        Assert.Equal(HttpStatusCode.OK, proof.StatusCode);
        var proofBody = await proof.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Kept", proofBody, StringComparison.Ordinal);
        Assert.Equal(canonical, TestVault.OpenLink(JsonDocument.Parse(proofBody).RootElement.GetProperty("document").GetRawText(), sample.LinkKey));

        var edition = ReadEdition(DatabasePath, link.EditionId);
        Assert.Equal(sample.Envelope, edition.Document);
        Assert.Equal(id, edition.DraftId);
        RejectEditionWrite(DatabasePath, "UPDATE editions SET document_json = $value WHERE id = $id;", link.EditionId, """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Changed","version":1}""");
        RejectEditionWrite(DatabasePath, "UPDATE editions SET owner_key_hash = $value, document_json = '{\"blocks\":[],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\"Changed\",\"version\":1}' WHERE id = $id;", link.EditionId, new string('a', 64));
        Assert.Equal(sample.Envelope, ReadEdition(DatabasePath, link.EditionId).Document);
        Assert.Equal(newHash, ReadEdition(DatabasePath, link.EditionId).OwnerHash);

        Assert.Null(store.Rotate(credentialId, 5));
        Assert.Equal(1L, CountRows(DatabasePath, "sessions"));
        Assert.Equal(newHash, ReadOwner(DatabasePath, "drafts", id));
        Assert.Equal(5L, ReadSignCount(DatabasePath, credentialId));
    }

    [Fact]
    public async Task Zero_sign_count_rotates_the_desk_and_a_rejected_count_writes_nothing()
    {
        Assert.True(CredentialStore.CounterAccepted(0, 0));
        Assert.True(CredentialStore.CounterAccepted(0, 1));
        Assert.True(CredentialStore.CounterAccepted(4, 5));
        Assert.False(CredentialStore.CounterAccepted(4, 4));
        Assert.False(CredentialStore.CounterAccepted(4, 3));
        Assert.True(CredentialStore.CounterAccepted(1, 0));
        Assert.False(CredentialStore.CounterAccepted(0, -1));
        Assert.False(CredentialStore.CounterAccepted(-1, 0));
        Assert.False(CredentialStore.CounterAccepted(-1, -1));

        const string canonical = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Kept"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Kept title","version":1}""";
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var protectedDraft = TestVault.Protect(canonical);
        using var saved = await PutDraft(client, id, cookie, protectedDraft.Envelope);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        using var sealedResponse = await Seal(client, id, cookie, TestVault.SealOf(canonical).RequestJson);
        var link = await ReadSeal(sealedResponse);

        var store = _factory.Services.GetRequiredService<CredentialStore>();
        var oldHash = DeskKey.Hash(cookie);
        var credentialId = new byte[] { 8, 7, 6, 5, 4, 3, 2, 1 };
        var publicKey = new byte[] { 4, 4, 4, 4 };
        var sessionsBefore = CountRows(DatabasePath, "sessions");
        Assert.True(store.Attach(oldHash, credentialId, publicKey, 0));
        try
        {
            Assert.Equal(0L, ReadSignCount(DatabasePath, credentialId));
            Assert.Equal(sessionsBefore, CountRows(DatabasePath, "sessions"));
            Assert.Empty(ReadSessionsForCredential(DatabasePath, credentialId));

            var first = store.Rotate(credentialId, 0);
            Assert.NotNull(first);
            var firstHash = DeskKey.Hash(first.OwnerKey);
            Assert.NotEqual(cookie, first.OwnerKey);
            Assert.True(DeskKey.LooksLikeKey(first.OwnerKey));
            Assert.True(DeskKey.LooksLikeKey(first.SessionToken));
            Assert.Equal(firstHash, ReadOwner(DatabasePath, "drafts", id));
            Assert.Equal(firstHash, ReadOwner(DatabasePath, "editions", link.EditionId));
            Assert.Equal(firstHash, ReadCredentialOwner(DatabasePath, credentialId));
            Assert.Equal(0L, CountHash(DatabasePath, "drafts", oldHash));
            Assert.Equal(0L, CountHash(DatabasePath, "editions", oldHash));
            Assert.Equal(0L, CountHash(DatabasePath, "credentials", oldHash));
            Assert.Equal(0L, ReadSignCount(DatabasePath, credentialId));
            Assert.Equal(sessionsBefore + 1, CountRows(DatabasePath, "sessions"));
            var firstSessions = ReadSessionsForCredential(DatabasePath, credentialId);
            var firstSession = Assert.Single(firstSessions);
            Assert.Equal(DeskKey.Hash(first.SessionToken), firstSession.TokenHash);
            Assert.NotEqual(first.SessionToken, firstSession.TokenHash);
            Assert.NotEqual(first.OwnerKey, firstSession.TokenHash);
            Assert.Equal(TimeSpan.FromDays(14), ParseStamp(firstSession.ExpiresAt) - ParseStamp(firstSession.CreatedAt));
            Assert.Equal(32, firstSession.CredentialRowId.Length);
            AssertCookieAbsentFromFiles(DatabasePath, first.OwnerKey);
            AssertCookieAbsentFromFiles(DatabasePath, first.SessionToken);
            AssertCookieAbsentFromFiles(DatabasePath, cookie);

            using var oldRead = await GetDraft(client, id, cookie);
            Assert.Equal(HttpStatusCode.NotFound, oldRead.StatusCode);
            Assert.Equal("""{"error":"not_found"}""", await oldRead.Content.ReadAsStringAsync());
            using var firstRead = await GetDraft(client, id, first.OwnerKey);
            Assert.Equal(HttpStatusCode.OK, firstRead.StatusCode);
            var firstBody = await firstRead.Content.ReadAsStringAsync();
            Assert.DoesNotContain("Kept title", firstBody, StringComparison.Ordinal);
            Assert.Equal(canonical, TestVault.OpenDraft(JsonDocument.Parse(firstBody).RootElement.GetProperty("envelope").GetRawText(), protectedDraft.Owner));

            var second = store.Rotate(credentialId, 0);
            Assert.NotNull(second);
            Assert.NotEqual(first.OwnerKey, second.OwnerKey);
            var secondHash = DeskKey.Hash(second.OwnerKey);
            Assert.Equal(secondHash, ReadOwner(DatabasePath, "drafts", id));
            Assert.Equal(secondHash, ReadOwner(DatabasePath, "editions", link.EditionId));
            Assert.Equal(secondHash, ReadCredentialOwner(DatabasePath, credentialId));
            Assert.Equal(0L, CountHash(DatabasePath, "drafts", firstHash));
            Assert.Equal(0L, CountHash(DatabasePath, "editions", firstHash));
            Assert.Equal(0L, CountHash(DatabasePath, "credentials", firstHash));
            Assert.Equal(0L, ReadSignCount(DatabasePath, credentialId));
            Assert.Equal(sessionsBefore + 2, CountRows(DatabasePath, "sessions"));
            var secondSessions = ReadSessionsForCredential(DatabasePath, credentialId);
            Assert.Equal(2, secondSessions.Count);
            Assert.Contains(secondSessions, row => row.TokenHash == DeskKey.Hash(first.SessionToken));
            Assert.Contains(secondSessions, row => row.TokenHash == DeskKey.Hash(second.SessionToken));
            Assert.NotEqual(second.SessionToken, DeskKey.Hash(second.SessionToken));
            AssertCookieAbsentFromFiles(DatabasePath, second.OwnerKey);
            AssertCookieAbsentFromFiles(DatabasePath, second.SessionToken);

            using var retiredRead = await GetDraft(client, id, first.OwnerKey);
            Assert.Equal(HttpStatusCode.NotFound, retiredRead.StatusCode);
            using var secondRead = await GetDraft(client, id, second.OwnerKey);
            Assert.Equal(HttpStatusCode.OK, secondRead.StatusCode);

            Assert.Null(store.Rotate(credentialId, -1));
            Assert.Equal(sessionsBefore + 2, CountRows(DatabasePath, "sessions"));
            Assert.Equal(2, ReadSessionsForCredential(DatabasePath, credentialId).Count);
            Assert.Equal(0L, ReadSignCount(DatabasePath, credentialId));
            Assert.Equal(secondHash, ReadOwner(DatabasePath, "drafts", id));
            Assert.Equal(secondHash, ReadOwner(DatabasePath, "editions", link.EditionId));
            Assert.Equal(secondHash, ReadCredentialOwner(DatabasePath, credentialId));
        }
        finally
        {
            DeleteCredential(DatabasePath, credentialId);
        }
    }

    [Fact]
    public async Task Passkey_challenges_stay_out_of_sqlite_and_a_stale_assertion_is_limited()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);

        using var missingHeader = await PostEmpty(client, "/sessions/options", cookie, header: false);
        Assert.Equal(HttpStatusCode.BadRequest, missingHeader.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", await missingHeader.Content.ReadAsStringAsync());
        Assert.False(missingHeader.Headers.Contains("Set-Cookie"));

        using var signOptions = await PostEmpty(client, "/sessions/options", cookie: null, header: true);
        Assert.Equal(HttpStatusCode.OK, signOptions.StatusCode);
        var signBody = await signOptions.Content.ReadAsStringAsync();
        using (var document = JsonDocument.Parse(signBody))
        {
            Assert.Equal("localhost", document.RootElement.GetProperty("rpId").GetString());
            Assert.Equal(0, document.RootElement.GetProperty("allowCredentials").GetArrayLength());
            Assert.Equal("required", document.RootElement.GetProperty("userVerification").GetString());
            var challenge = document.RootElement.GetProperty("challenge").GetString();
            Assert.NotNull(challenge);
            Assert.DoesNotContain("5080", signBody, StringComparison.Ordinal);
            AssertCookieAbsentFromFiles(DatabasePath, challenge);
            foreach (var line in _factory.Capture.Lines)
            {
                Assert.DoesNotContain(challenge, line, StringComparison.Ordinal);
                Assert.DoesNotContain(cookie, line, StringComparison.Ordinal);
            }
        }

        Assert.False(signOptions.Headers.Contains("Set-Cookie"));
        AssertSecurityHeaders(signOptions);

        using var attachMissing = await PostEmpty(client, "/credentials/options", cookie: null, header: true);
        Assert.Equal(HttpStatusCode.NotFound, attachMissing.StatusCode);
        Assert.False(attachMissing.Headers.Contains("Set-Cookie"));
        Assert.Equal(0L, CountRows(DatabasePath, "credentials"));

        using var attachHeader = await PostEmpty(client, "/credentials", cookie, header: false);
        Assert.Equal(HttpStatusCode.BadRequest, attachHeader.StatusCode);
        Assert.Equal(0L, CountRows(DatabasePath, "credentials"));

        using var attachOptions = await PostEmpty(client, "/credentials/options", cookie, header: true);
        Assert.Equal(HttpStatusCode.OK, attachOptions.StatusCode);
        var attachBody = await attachOptions.Content.ReadAsStringAsync();
        using (var document = JsonDocument.Parse(attachBody))
        {
            Assert.Equal("localhost", document.RootElement.GetProperty("rp").GetProperty("id").GetString());
            Assert.Equal("Quoin", document.RootElement.GetProperty("rp").GetProperty("name").GetString());
            Assert.Equal("required", document.RootElement.GetProperty("authenticatorSelection").GetProperty("residentKey").GetString());
            Assert.Equal("required", document.RootElement.GetProperty("authenticatorSelection").GetProperty("userVerification").GetString());
            var challenge = document.RootElement.GetProperty("challenge").GetString();
            Assert.NotNull(challenge);
            Assert.DoesNotContain("5080", attachBody, StringComparison.Ordinal);
            Assert.DoesNotContain("desk@", attachBody, StringComparison.Ordinal);
            AssertCookieAbsentFromFiles(DatabasePath, challenge);
            foreach (var line in _factory.Capture.Lines)
            {
                Assert.DoesNotContain(challenge, line, StringComparison.Ordinal);
            }
        }

        Assert.Equal(0L, CountRows(DatabasePath, "credentials"));
        Assert.Equal(0L, CountRows(DatabasePath, "sessions"));

        for (var i = 0; i < RateWindow.AssertionLimit; i++)
        {
            using var rejected = await PostJson(client, "/sessions", "{}");
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("""{"error":"bad_request"}""", await rejected.Content.ReadAsStringAsync());
        }

        using var limited = await PostJson(client, "/sessions", "{}");
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.Equal("""{"error":"too_many"}""", await limited.Content.ReadAsStringAsync());
        Assert.False(limited.Headers.Contains("Set-Cookie"));
        Assert.Equal(0L, CountRows(DatabasePath, "sessions"));
        Assert.Equal(0L, CountRows(DatabasePath, "credentials"));
        AssertSecurityHeaders(limited);
    }

    [Fact]
    public async Task Public_id_round_trips_and_follows_the_passkey()
    {
        Assert.Equal("000g40r40m30e209", PublicId.Crockford([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
        Assert.Equal("000g-40r4-0m30-e209", PublicId.Format("000g40r40m30e209"));

        using var material = TestVault.Create();
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);

        using var register = new HttpRequestMessage(HttpMethod.Put, "/identity");
        register.Headers.Add("X-Quoin-Request", "1");
        register.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        register.Content = new StringContent(material.RegisterJson(), System.Text.Encoding.UTF8, "application/json");
        var registered = await client.SendAsync(register);
        var body = await registered.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, registered.StatusCode);
        using (var parsed = JsonDocument.Parse(body))
        {
            Assert.Equal(PublicId.Format(material.PublicId), parsed.RootElement.GetProperty("publicId").GetString());
            Assert.Equal(BytesCodec.Base64Url(material.EncSpki), parsed.RootElement.GetProperty("encPublicKey").GetString());
            Assert.Equal(BytesCodec.Base64Url(material.SignSpki), parsed.RootElement.GetProperty("signPublicKey").GetString());
            Assert.False(parsed.RootElement.TryGetProperty("encPrivateKey", out _));
        }

        using var againRequest = new HttpRequestMessage(HttpMethod.Put, "/identity");
        againRequest.Headers.Add("X-Quoin-Request", "1");
        againRequest.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        againRequest.Content = new StringContent(material.RegisterJson(), System.Text.Encoding.UTF8, "application/json");
        var again = await client.SendAsync(againRequest);
        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        Assert.Equal(body, await again.Content.ReadAsStringAsync());

        using var other = TestVault.Create();
        using var conflictRequest = new HttpRequestMessage(HttpMethod.Put, "/identity");
        conflictRequest.Headers.Add("X-Quoin-Request", "1");
        conflictRequest.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        conflictRequest.Content = new StringContent(other.RegisterJson(), System.Text.Encoding.UTF8, "application/json");
        var conflict = await client.SendAsync(conflictRequest);
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        Assert.Equal("""{"error":"key_exists"}""", await conflict.Content.ReadAsStringAsync());

        using var lookup = await client.GetAsync("/keys/" + PublicId.Format(material.PublicId));
        Assert.Equal(HttpStatusCode.OK, lookup.StatusCode);
        Assert.Equal(body, await lookup.Content.ReadAsStringAsync());
        using var missing = await client.GetAsync("/keys/0000000000000000");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);

        var identities = _factory.Services.GetRequiredService<IdentityStore>();
        Assert.Equal(material.PublicId, identities.FindByOwner(DeskKey.Hash(cookie))!.PublicId);

        var store = _factory.Services.GetRequiredService<CredentialStore>();
        var credentialId = new byte[] { 4, 4, 4, 4, 3, 3, 3, 3 };
        Assert.True(store.Attach(DeskKey.Hash(cookie), credentialId, [1, 2, 3], 1));
        try
        {
            var rotation = store.Rotate(credentialId, 2);
            Assert.NotNull(rotation);
            Assert.Null(identities.FindByOwner(DeskKey.Hash(cookie)));
            Assert.Equal(material.PublicId, identities.FindByOwner(DeskKey.Hash(rotation.OwnerKey))!.PublicId);
            Assert.Equal(material.PublicId, identities.FindByPublicId(PublicId.Format(material.PublicId))!.PublicId);
            AssertTextAbsent(DatabasePath, "encPrivateKey");
        }
        finally
        {
            DeleteCredential(DatabasePath, credentialId);
        }
    }

    [Fact]
    public async Task A_zero_count_from_hello_keeps_a_count_stored_by_an_older_browser()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var store = _factory.Services.GetRequiredService<CredentialStore>();
        var credentialId = new byte[] { 6, 6, 6, 6, 6, 6, 6, 6 };
        Assert.True(store.Attach(DeskKey.Hash(cookie), credentialId, [9], 4));
        try
        {
            var rotation = store.Rotate(credentialId, 0);
            Assert.NotNull(rotation);
            Assert.NotEqual(cookie, rotation.OwnerKey);
            Assert.Equal(4L, ReadSignCount(DatabasePath, credentialId));
            Assert.Equal(DeskKey.Hash(rotation.OwnerKey), ReadOwner(DatabasePath, "drafts", id));
            Assert.Null(store.Rotate(credentialId, 4));
            Assert.Equal(4L, ReadSignCount(DatabasePath, credentialId));
        }
        finally
        {
            DeleteCredential(DatabasePath, credentialId);
        }
    }

    [Fact]
    public void Sign_count_and_verification_reasons_name_the_failure()
    {
        var data = new byte[37];
        data[36] = 7;
        Assert.Equal(7u, PasskeyCeremony.ReadSignCount(data));
        data[36] = 0;
        Assert.Equal(0u, PasskeyCeremony.ReadSignCount(data));
        Assert.Null(PasskeyCeremony.ReadSignCount(null));
        Assert.Null(PasskeyCeremony.ReadSignCount(new byte[36]));
        Assert.Equal("origin mismatch: bad origin", PasskeyCeremony.DescribeVerification(new ArgumentException("bad origin")));
        Assert.Equal("rpId mismatch: bad rpid", PasskeyCeremony.DescribeVerification(new ArgumentException("bad rpid")));
        Assert.Equal("counter: signCount went backwards", PasskeyCeremony.DescribeVerification(new ArgumentException("signCount went backwards")));
        Assert.Equal("fido2: signature", PasskeyCeremony.DescribeVerification(new ArgumentException("signature")));
    }

    [Fact]
    public async Task Unknown_passkey_is_logged_without_the_credential_id()
    {
        const string rawId = "AQIDBAUG";
        var logs = new ListLogger();
        using var ceremony = CeremonyFor(logs);
        var body = "{\"id\":\"" + rawId + "\",\"rawId\":\"" + rawId + "\",\"type\":\"public-key\",\"response\":{\"authenticatorData\":\"AQID\",\"clientDataJSON\":\"e30\",\"signature\":\"AQID\"}}";
        var result = await ceremony.Passkeys.CompleteSignIn(body);
        Assert.Null(result.Rotation);
        Assert.Equal("unknown_credential", result.Error);
        Assert.Equal("unknown credential", result.Reason);
        var line = Assert.Single(logs.Lines);
        Assert.Equal("Sign-in failed: unknown credential", line);
        Assert.DoesNotContain(rawId, line, StringComparison.Ordinal);
    }

    [Fact]
    public async Task An_empty_prf_result_does_not_hide_the_credential()
    {
        const string rawId = "AQIDBAUG";
        var logs = new ListLogger();
        using var ceremony = CeremonyFor(logs);
        var body = "{\"id\":\"" + rawId + "\",\"rawId\":\"" + rawId + "\",\"type\":\"public-key\",\"clientExtensionResults\":{\"prf\":{\"results\":{\"first\":{}}}},\"response\":{\"authenticatorData\":\"AQID\",\"clientDataJSON\":\"e30\",\"signature\":\"AQID\"}}";
        var result = await ceremony.Passkeys.CompleteSignIn(body);
        Assert.Null(result.Rotation);
        Assert.Equal("unknown_credential", result.Error);
        Assert.Equal("unknown credential", result.Reason);
        // The runtime names the rejected extension bytes Base-64.
        Assert.Contains(logs.Lines, line =>
            line.Contains("prf.results.first", StringComparison.Ordinal)
            && line.Contains("Base-64", StringComparison.Ordinal));
        Assert.DoesNotContain(logs.Lines, line => line.Contains(rawId, StringComparison.Ordinal));
        Assert.DoesNotContain(logs.Lines, line => line.Contains("assertion body is not a credential", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_known_passkey_with_no_challenge_is_logged_as_missing()
    {
        var logs = new ListLogger();
        using var ceremony = CeremonyFor(logs);
        var credentialId = new byte[] { 3, 3, 3, 3 };
        Assert.True(ceremony.Store.Attach(new string('c', 64), credentialId, [1], 1));
        var rawId = BytesCodec.Base64Url(credentialId);
        var body = "{\"id\":\"" + rawId + "\",\"rawId\":\"" + rawId + "\",\"type\":\"public-key\",\"response\":{\"authenticatorData\":\"AQID\",\"clientDataJSON\":\"e30\",\"signature\":\"AQID\"}}";
        var result = await ceremony.Passkeys.CompleteSignIn(body);
        Assert.Null(result.Rotation);
        Assert.Equal("bad_request", result.Error);
        Assert.Equal("challenge missing", result.Reason);
        Assert.Equal("Sign-in failed: challenge missing", Assert.Single(logs.Lines));
        Assert.DoesNotContain(rawId, Assert.Single(logs.Lines), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Fresh_library_keeps_the_previous_desk()
    {
        using var first = TestVault.Create();
        using var second = TestVault.Create();
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        using var register = new HttpRequestMessage(HttpMethod.Put, "/identity");
        register.Headers.Add("X-Quoin-Request", "1");
        register.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        register.Content = new StringContent(first.RegisterJson(), System.Text.Encoding.UTF8, "application/json");
        var registered = await client.SendAsync(register);
        Assert.Equal(HttpStatusCode.OK, registered.StatusCode);

        var freshJson = second.RegisterJson();
        freshJson = freshJson[..^1] + ",\"fresh\":true}";
        using var freshRequest = new HttpRequestMessage(HttpMethod.Put, "/identity");
        freshRequest.Headers.Add("X-Quoin-Request", "1");
        freshRequest.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        freshRequest.Content = new StringContent(freshJson, System.Text.Encoding.UTF8, "application/json");
        var fresh = await client.SendAsync(freshRequest);
        Assert.Equal(HttpStatusCode.OK, fresh.StatusCode);
        var freshCookie = RequireCookie(fresh);
        Assert.NotEqual(cookie, freshCookie);

        var identities = _factory.Services.GetRequiredService<IdentityStore>();
        Assert.Equal(first.PublicId, identities.FindByOwner(DeskKey.Hash(cookie))!.PublicId);
        Assert.Equal(second.PublicId, identities.FindByOwner(DeskKey.Hash(freshCookie))!.PublicId);
    }

    [Fact]
    public async Task Corrupt_identity_row_is_not_found_not_server_error()
    {
        using var client = CreateClient();
        var cookie = DeskKey.Create();
        var owner = DeskKey.Hash(cookie);
        using (var connection = OpenDb(DatabasePath))
        {
            using var command = connection.CreateCommand();
            command.CommandText = """
                INSERT INTO identities (
                    id, owner_key_hash, public_id, enc_public_key, sign_public_key, created_at)
                VALUES ($id, $owner, $public, $enc, $sign, $created);
                """;
            command.Parameters.Add("$id", SqliteType.Text).Value = Convert.ToHexString(Guid.NewGuid().ToByteArray()).ToLowerInvariant();
            command.Parameters.Add("$owner", SqliteType.Text).Value = owner;
            command.Parameters.Add("$public", SqliteType.Text).Value = "short";
            command.Parameters.Add("$enc", SqliteType.Blob).Value = new byte[91];
            command.Parameters.Add("$sign", SqliteType.Blob).Value = new byte[91];
            command.Parameters.Add("$created", SqliteType.Text).Value = "2026-01-01T00:00:00Z";
            command.ExecuteNonQuery();
        }

        using var identityRequest = new HttpRequestMessage(HttpMethod.Get, "/identity");
        identityRequest.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        var identity = await client.SendAsync(identityRequest);
        Assert.Equal(HttpStatusCode.NotFound, identity.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", await identity.Content.ReadAsStringAsync());

        using var deskRequest = new HttpRequestMessage(HttpMethod.Get, "/desk");
        deskRequest.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        var desk = await client.SendAsync(deskRequest);
        Assert.Equal(HttpStatusCode.OK, desk.StatusCode);
        Assert.Equal("""{"attached":false}""", await desk.Content.ReadAsStringAsync());

        using var missingDesk = await client.GetAsync("/desk");
        Assert.Equal(HttpStatusCode.NotFound, missingDesk.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", await missingDesk.Content.ReadAsStringAsync());
    }

    private static CeremonyFixture CeremonyFor(ListLogger logs)
    {
        var path = Path.Combine(Path.GetTempPath(), "quoin-sign-" + Guid.NewGuid().ToString("N") + ".sqlite");
        var store = new CredentialStore(path);
        return new CeremonyFixture(path, store, new PasskeyCeremony(store, new CeremonyCache(), logs));
    }

    private sealed class CeremonyFixture(string path, CredentialStore store, PasskeyCeremony passkeys) : IDisposable
    {
        public CredentialStore Store { get; } = store;

        public PasskeyCeremony Passkeys { get; } = passkeys;

        public void Dispose()
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
    }

    private sealed class ListLogger : ILogger<PasskeyCeremony>
    {
        public List<string> Lines { get; } = [];

        public IDisposable BeginScope<TState>(TState state) where TState : notnull => NullScope.Instance;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            Lines.Add(formatter(state, exception));
        }

        private sealed class NullScope : IDisposable
        {
            public static readonly NullScope Instance = new();

            public void Dispose()
            {
            }
        }
    }

    private static async Task<HttpResponseMessage> PostEmpty(HttpClient client, string path, string? cookie, bool header)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path);
        if (header)
        {
            request.Headers.Add("X-Quoin-Request", "1");
        }

        if (!string.IsNullOrEmpty(cookie))
        {
            request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        }

        return await client.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> PostJson(HttpClient client, string path, string json)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path);
        request.Headers.Add("X-Quoin-Request", "1");
        request.Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json");
        return await client.SendAsync(request);
    }

    private static long CountRows(string databasePath, string table)
    {
        if (table is not ("sessions" or "credentials"))
        {
            throw new InvalidOperationException("Unknown table.");
        }

        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = table == "sessions"
            ? "SELECT COUNT(*) FROM sessions;"
            : "SELECT COUNT(*) FROM credentials;";
        return Convert.ToInt64(command.ExecuteScalar());
    }

    private static long CountHash(string databasePath, string table, string hash)
    {
        if (table is not ("drafts" or "editions" or "credentials" or "key_backups"))
        {
            throw new InvalidOperationException("Unknown table.");
        }

        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = table switch
        {
            "drafts" => "SELECT COUNT(*) FROM drafts WHERE owner_key_hash = $hash;",
            "editions" => "SELECT COUNT(*) FROM editions WHERE owner_key_hash = $hash;",
            "key_backups" => "SELECT COUNT(*) FROM key_backups WHERE owner_key_hash = $hash;",
            _ => "SELECT COUNT(*) FROM credentials WHERE owner_key_hash = $hash;"
        };
        command.Parameters.Add("$hash", SqliteType.Text).Value = hash;
        return Convert.ToInt64(command.ExecuteScalar());
    }

    private static string ReadOwner(string databasePath, string table, string id)
    {
        if (table is not ("drafts" or "editions"))
        {
            throw new InvalidOperationException("Unknown table.");
        }

        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = table == "drafts"
            ? "SELECT owner_key_hash FROM drafts WHERE id = $id;"
            : "SELECT owner_key_hash FROM editions WHERE id = $id;";
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        var value = command.ExecuteScalar() as string;
        Assert.NotNull(value);
        return value;
    }

    private static long ReadSignCount(string databasePath, byte[] credentialId)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT sign_count FROM credentials WHERE credential_id = $id;";
        command.Parameters.Add("$id", SqliteType.Blob).Value = credentialId;
        return Convert.ToInt64(command.ExecuteScalar());
    }

    private static string ReadCredentialOwner(string databasePath, byte[] credentialId)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT owner_key_hash FROM credentials WHERE credential_id = $id;";
        command.Parameters.Add("$id", SqliteType.Blob).Value = credentialId;
        var value = command.ExecuteScalar() as string;
        Assert.NotNull(value);
        return value;
    }

    private sealed record SessionRow(string CredentialRowId, string TokenHash, string ExpiresAt, string CreatedAt);

    private static SessionRow ReadSession(string databasePath)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT credential_id, token_hash, expires_at, created_at FROM sessions;";
        using var reader = command.ExecuteReader();
        Assert.True(reader.Read());
        return new SessionRow(reader.GetString(0), reader.GetString(1), reader.GetString(2), reader.GetString(3));
    }

    private static List<SessionRow> ReadSessionsForCredential(string databasePath, byte[] credentialId)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT sessions.credential_id, sessions.token_hash, sessions.expires_at, sessions.created_at
            FROM sessions
            INNER JOIN credentials ON credentials.id = sessions.credential_id
            WHERE credentials.credential_id = $id
            ORDER BY sessions.created_at ASC, sessions.id ASC;
            """;
        command.Parameters.Add("$id", SqliteType.Blob).Value = credentialId;
        using var reader = command.ExecuteReader();
        var rows = new List<SessionRow>();
        while (reader.Read())
        {
            rows.Add(new SessionRow(reader.GetString(0), reader.GetString(1), reader.GetString(2), reader.GetString(3)));
        }

        return rows;
    }

    private static void DeleteCredential(string databasePath, byte[] credentialId)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "DELETE FROM credentials WHERE credential_id = $id;";
        command.Parameters.Add("$id", SqliteType.Blob).Value = credentialId;
        command.ExecuteNonQuery();
    }
}
