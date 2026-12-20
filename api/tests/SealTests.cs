using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Xunit;

namespace Quoin.Tests;

/// <summary>
/// Seal, proof, and mark HTTP tests. Shares the factory and helpers on the main ShellTests declaration.
/// </summary>
public sealed partial class ShellTests
{
    /// <summary>
    /// Seal stores the content hash and the encrypted snapshot, hashes the proof token, and never writes the raw token or plaintext.
    /// </summary>
    /// <remarks>
    /// Side effects: creates a draft, seals it, reads sqlite, and fetches the proof and marks.
    /// </remarks>
    [Fact]
    public async Task Seal_stores_the_hash_and_the_snapshot_and_forgets_the_token()
    {
        const string canonical = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Hash me"}],"pageCount":8,"runningHead":"Head","thicknessMm":0.12,"title":"Sealed","version":1}""";
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var sample = TestVault.SealOf(canonical, pageCount: 8, thickness: 0.12m);
        using var saved = await PutDraft(client, id, cookie, canonical);
        // A plaintext document is not a draft envelope, so the save is refused.
        Assert.Equal(HttpStatusCode.BadRequest, saved.StatusCode);

        using var sealedResponse = await Seal(client, id, cookie, sample.RequestJson);
        var link = await ReadSeal(sealedResponse);
        var expectedHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(canonical))).ToLowerInvariant();
        Assert.Equal(expectedHash, link.ContentHash);
        Assert.Equal(DocumentJson.ContentHash(canonical), link.ContentHash);
        Assert.Equal(32, link.EditionId.Length);
        Assert.Equal(32, link.ProofId.Length);
        Assert.NotEqual(link.Token, link.ContentHash);

        var edition = ReadEdition(DatabasePath, link.EditionId);
        Assert.Equal(id, edition.DraftId);
        Assert.Equal(DeskKey.Hash(cookie), edition.OwnerHash);
        Assert.Equal(expectedHash, edition.ContentHash);
        Assert.Equal(sample.Envelope, edition.Document);
        Assert.DoesNotContain("Hash me", edition.Document, StringComparison.Ordinal);
        Assert.DoesNotContain(canonical, edition.Document, StringComparison.Ordinal);
        Assert.StartsWith("{", edition.LinkWrap, StringComparison.Ordinal);
        // The wrap holds the link key encrypted to the owner; the raw key must not be stored.
        Assert.DoesNotContain(Convert.ToBase64String(sample.LinkKey), edition.LinkWrap, StringComparison.Ordinal);
        Assert.Equal(8L, edition.PageCount);
        Assert.Equal((double)0.12m, edition.Thickness, 5);
        Assert.Equal(link.ExpiresAt, ReadProofExpiry(DatabasePath, link.ProofId).ExpiresAt);
        var proof = ReadProofExpiry(DatabasePath, link.ProofId);
        Assert.Equal(DeskKey.Hash(link.Token), proof.TokenHash);
        Assert.NotEqual(link.Token, proof.TokenHash);
        Assert.Null(proof.RevokedAt);
        Assert.Equal(TimeSpan.FromDays(7), ParseStamp(proof.ExpiresAt) - ParseStamp(proof.CreatedAt));
        AssertCookieAbsentFromFiles(DatabasePath, link.Token);

        using (var connection = OpenDb(DatabasePath))
        {
            AssertColumns(connection, "editions", "id", "draft_id", "owner_key_hash", "content_hash", "document_json", "page_count", "thickness_mm", "sealed_at", "link_wrap");
            AssertColumns(connection, "proofs", "id", "edition_id", "token_hash", "expires_at", "revoked_at", "created_at");
            AssertColumns(connection, "marks", "id", "edition_id", "proof_id", "block_id", "range_start", "range_end", "kind", "body", "label", "created_at");
            AssertColumns(connection, "credentials", "id", "credential_id", "public_key", "sign_count", "owner_key_hash", "created_at");
            AssertColumns(connection, "sessions", "id", "credential_id", "token_hash", "expires_at", "created_at");
            var sessionSql = TableSql(connection, "sessions");
            Assert.Contains("REFERENCES credentials(id)", sessionSql, StringComparison.Ordinal);
            Assert.Contains("ON DELETE SET NULL", TableSql(connection, "editions"), StringComparison.Ordinal);
            Assert.Contains("ON DELETE CASCADE", TableSql(connection, "proofs"), StringComparison.Ordinal);
            var markSql = TableSql(connection, "marks");
            Assert.Contains("REFERENCES editions(id) ON DELETE CASCADE", markSql, StringComparison.Ordinal);
            Assert.Contains("REFERENCES proofs(id) ON DELETE CASCADE", markSql, StringComparison.Ordinal);
        }

        using var proofResponse = await GetProof(client, link.Token);
        var proofBody = await proofResponse.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, proofResponse.StatusCode);
        Assert.DoesNotContain(canonical, proofBody, StringComparison.Ordinal);
        Assert.DoesNotContain("Hash me", proofBody, StringComparison.Ordinal);
        Assert.DoesNotContain(link.Token, proofBody, StringComparison.Ordinal);
        Assert.DoesNotContain(link.ProofId, proofBody, StringComparison.Ordinal);
        Assert.False(proofBody.Contains("linkWrap", StringComparison.Ordinal));
        using (var parsed = JsonDocument.Parse(proofBody))
        {
            var opened = TestVault.OpenLink(parsed.RootElement.GetProperty("document").GetRawText(), sample.LinkKey);
            Assert.Equal(canonical, opened);
            Assert.Equal("Hash me", JsonDocument.Parse(opened).RootElement.GetProperty("blocks")[0].GetProperty("text").GetString());
            Assert.Equal(expectedHash, parsed.RootElement.GetProperty("contentHash").GetString());
            Assert.Equal(0, parsed.RootElement.GetProperty("marks").GetArrayLength());
        }

        AssertTextAbsent(DatabasePath, "Hash me");

        using var draftResponse = await GetDraft(client, id, cookie);
        var draftBody = await draftResponse.Content.ReadAsStringAsync();
        Assert.DoesNotContain(link.Token, draftBody, StringComparison.Ordinal);

        using var marksResponse = await GetMarks(client, link.EditionId, cookie);
        var marksBody = await marksResponse.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, marksResponse.StatusCode);
        using (var parsedMarks = JsonDocument.Parse(marksBody))
        {
            Assert.Equal(0, parsedMarks.RootElement.GetProperty("marks").GetArrayLength());
            Assert.True(parsedMarks.RootElement.GetProperty("linkWrap").ValueKind == JsonValueKind.Object);
        }
        Assert.DoesNotContain(link.Token, marksBody, StringComparison.Ordinal);
        AssertSecurityHeaders(proofResponse);
    }

    /// <summary>
    /// A second seal writes a new edition. The first snapshot stays frozen even after the draft would have changed.
    /// </summary>
    /// <remarks>
    /// Side effects: creates a draft and seals it twice.
    /// </remarks>
    [Fact]
    public async Task Second_seal_keeps_the_first_snapshot_after_the_draft_changes()
    {
        const string first = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"sealed-alpha"}],"pageCount":4,"runningHead":"","thicknessMm":0.08,"title":"First","version":1}""";
        const string second = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"edited-beta"}],"pageCount":8,"runningHead":"Later","thicknessMm":0.2,"title":"Second","version":1}""";
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var firstSample = TestVault.SealOf(first, pageCount: 4, thickness: 0.08m);
        var secondSample = TestVault.SealOf(second, pageCount: 8, thickness: 0.2m);

        using var firstSeal = await Seal(client, id, cookie, firstSample.RequestJson);
        var firstLink = await ReadSeal(firstSeal);
        var frozen = ReadEdition(DatabasePath, firstLink.EditionId);
        Assert.Equal(firstSample.Envelope, frozen.Document);
        Assert.DoesNotContain("sealed-alpha", frozen.Document, StringComparison.Ordinal);

        using (var during = await GetProof(client, firstLink.Token))
        {
            var duringBody = await during.Content.ReadAsStringAsync();
            Assert.Equal(HttpStatusCode.OK, during.StatusCode);
            Assert.DoesNotContain("sealed-alpha", duringBody, StringComparison.Ordinal);
            Assert.DoesNotContain("edited-beta", duringBody, StringComparison.Ordinal);
            using var parsed = JsonDocument.Parse(duringBody);
            var opened = TestVault.OpenLink(parsed.RootElement.GetProperty("document").GetRawText(), firstSample.LinkKey);
            using var openedJson = JsonDocument.Parse(opened);
            Assert.Equal(4, openedJson.RootElement.GetProperty("pageCount").GetInt32());
            Assert.Equal("sealed-alpha", openedJson.RootElement.GetProperty("blocks")[0].GetProperty("text").GetString());
        }

        using var secondSeal = await Seal(client, id, cookie, secondSample.RequestJson);
        var secondLink = await ReadSeal(secondSeal);
        Assert.DoesNotContain(firstLink.Token, secondLink.Json, StringComparison.Ordinal);
        Assert.NotEqual(firstLink.EditionId, secondLink.EditionId);

        var still = ReadEdition(DatabasePath, firstLink.EditionId);
        Assert.Equal(frozen, still);
        var next = ReadEdition(DatabasePath, secondLink.EditionId);
        Assert.Equal(secondSample.Envelope, next.Document);
        Assert.Equal(8L, next.PageCount);
        Assert.DoesNotContain("edited-beta", next.Document, StringComparison.Ordinal);
        Assert.Equal(second, TestVault.OpenLink(next.Document, secondSample.LinkKey));

        using var firstProof = await GetProof(client, firstLink.Token);
        var firstProofBody = await firstProof.Content.ReadAsStringAsync();
        Assert.DoesNotContain("sealed-alpha", firstProofBody, StringComparison.Ordinal);
        Assert.DoesNotContain("edited-beta", firstProofBody, StringComparison.Ordinal);
        Assert.DoesNotContain(firstLink.Token, firstProofBody, StringComparison.Ordinal);
        Assert.Equal(first, TestVault.OpenLink(JsonDocument.Parse(firstProofBody).RootElement.GetProperty("document").GetRawText(), firstSample.LinkKey));

        using var secondProof = await GetProof(client, secondLink.Token);
        var secondProofBody = await secondProof.Content.ReadAsStringAsync();
        Assert.DoesNotContain("edited-beta", secondProofBody, StringComparison.Ordinal);
        Assert.DoesNotContain("sealed-alpha", secondProofBody, StringComparison.Ordinal);
        AssertTextAbsent(DatabasePath, "sealed-alpha");
        AssertTextAbsent(DatabasePath, "edited-beta");
    }

    /// <summary>
    /// Edition columns other than a draft-id clear and an owner-hash rotation cannot be updated.
    /// Deleting the draft nulls draft_id and leaves the sealed copy readable.
    /// </summary>
    /// <remarks>
    /// Side effects: seals an edition, attempts forbidden updates, deletes the draft, and rotates the owner hash.
    /// </remarks>
    [Fact]
    public async Task Edition_fields_other_than_draft_id_cannot_be_updated()
    {
        const string canonical = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Locked"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Locked","version":1}""";
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        using var otherDraft = await PostDraftWithCookie(client, cookie);
        var otherId = await ReadId(otherDraft);
        var sample = TestVault.SealOf(canonical);
        using var sealedResponse = await Seal(client, id, cookie, sample.RequestJson);
        var link = await ReadSeal(sealedResponse);
        var before = ReadEdition(DatabasePath, link.EditionId);
        Assert.DoesNotContain("Locked", before.Document, StringComparison.Ordinal);

        RejectEditionWrite(DatabasePath, "UPDATE editions SET content_hash = $value WHERE id = $id;", link.EditionId, new string('a', 64));
        RejectEditionWrite(DatabasePath, "UPDATE editions SET document_json = $value WHERE id = $id;", link.EditionId, """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Changed","version":1}""");
        RejectEditionWrite(DatabasePath, "UPDATE editions SET page_count = $value WHERE id = $id;", link.EditionId, 4L);
        RejectEditionWrite(DatabasePath, "UPDATE editions SET thickness_mm = $value WHERE id = $id;", link.EditionId, 0.2d);
        RejectEditionWrite(DatabasePath, "UPDATE editions SET sealed_at = $value WHERE id = $id;", link.EditionId, "2001-01-01T00:00:00Z");
        RejectEditionWrite(DatabasePath, "UPDATE editions SET owner_key_hash = $value, document_json = '{\"blocks\":[],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\"Changed\",\"version\":1}' WHERE id = $id;", link.EditionId, new string('b', 64));
        RejectEditionWrite(DatabasePath, "UPDATE editions SET owner_key_hash = $value, draft_id = NULL WHERE id = $id;", link.EditionId, new string('e', 64));
        RejectEditionWrite(DatabasePath, "UPDATE editions SET id = $value WHERE id = $id;", link.EditionId, new string('c', 32));
        RejectEditionWrite(DatabasePath, "UPDATE editions SET draft_id = $value WHERE id = $id;", link.EditionId, otherId);
        Assert.Equal(before, ReadEdition(DatabasePath, link.EditionId));

        using (var connection = OpenDb(DatabasePath))
        {
            using var delete = connection.CreateCommand();
            delete.CommandText = "DELETE FROM drafts WHERE id = $id;";
            delete.Parameters.Add("$id", SqliteType.Text).Value = id;
            Assert.Equal(1, delete.ExecuteNonQuery());
        }

        var afterDelete = ReadEdition(DatabasePath, link.EditionId);
        // ON DELETE SET NULL clears the draft pointer; the sealed snapshot stays.
        Assert.Null(afterDelete.DraftId);
        Assert.Equal(before.Document, afterDelete.Document);
        Assert.Equal(before.ContentHash, afterDelete.ContentHash);
        Assert.Equal(before.PageCount, afterDelete.PageCount);
        Assert.Equal(before.Thickness, afterDelete.Thickness);
        Assert.Equal(before.SealedAt, afterDelete.SealedAt);
        Assert.Equal(before.OwnerHash, afterDelete.OwnerHash);

        using var still = await GetProof(client, link.Token);
        var stillBody = await still.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, still.StatusCode);
        Assert.DoesNotContain("Locked", stillBody, StringComparison.Ordinal);
        Assert.Equal(canonical, TestVault.OpenLink(JsonDocument.Parse(stillBody).RootElement.GetProperty("document").GetRawText(), sample.LinkKey));

        RejectEditionWrite(DatabasePath, "UPDATE editions SET draft_id = $value WHERE id = $id;", link.EditionId, otherId);
        RejectEditionWrite(DatabasePath, "UPDATE editions SET content_hash = $value WHERE id = $id;", link.EditionId, new string('d', 64));
        Assert.Null(ReadEdition(DatabasePath, link.EditionId).DraftId);
        Assert.Equal(before.Document, ReadEdition(DatabasePath, link.EditionId).Document);

        var rotatedHash = new string('f', 64);
        using (var connection = OpenDb(DatabasePath))
        {
            using var update = connection.CreateCommand();
            // Owner-hash rotation is the one update the trigger allows while draft_id stays put.
            update.CommandText = "UPDATE editions SET owner_key_hash = $value WHERE id = $id;";
            update.Parameters.Add("$value", SqliteType.Text).Value = rotatedHash;
            update.Parameters.Add("$id", SqliteType.Text).Value = link.EditionId;
            Assert.Equal(1, update.ExecuteNonQuery());
        }

        var rotated = ReadEdition(DatabasePath, link.EditionId);
        Assert.Equal(rotatedHash, rotated.OwnerHash);
        Assert.Null(rotated.DraftId);
        Assert.Equal(before.Document, rotated.Document);
        Assert.Equal(before.ContentHash, rotated.ContentHash);
        Assert.Equal(before.PageCount, rotated.PageCount);
        Assert.Equal(before.Thickness, rotated.Thickness);
        Assert.Equal(before.SealedAt, rotated.SealedAt);
        RejectEditionWrite(DatabasePath, "UPDATE editions SET document_json = $value WHERE id = $id;", link.EditionId, """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Changed","version":1}""");
        Assert.Equal(before.Document, ReadEdition(DatabasePath, link.EditionId).Document);
    }

    /// <summary>
    /// Expired, revoked, and unknown proof tokens all return the same not-found body, and a mark on an expired token writes nothing.
    /// </summary>
    /// <remarks>
    /// Side effects: seals two proofs, expires one in sqlite, and revokes the other.
    /// </remarks>
    [Fact]
    public async Task Expired_and_revoked_tokens_match_an_unknown_token()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        using var expiredSeal = await Seal(client, id, cookie, "{}");
        var expiredLink = await ReadSeal(expiredSeal);
        using var revokedSeal = await Seal(client, id, cookie, "{}");
        var revokedLink = await ReadSeal(revokedSeal);
        ExpireProof(DatabasePath, expiredLink.Token);

        using var revoke = await Revoke(client, revokedLink.ProofId, cookie);
        Assert.Equal(HttpStatusCode.OK, revoke.StatusCode);
        Assert.Equal("""{"revoked":true}""", await revoke.Content.ReadAsStringAsync());

        using var unknown = await GetProof(client, DeskKey.Create());
        using var expired = await GetProof(client, expiredLink.Token);
        using var revoked = await GetProof(client, revokedLink.Token);
        var unknownBody = await unknown.Content.ReadAsStringAsync();
        var expiredBody = await expired.Content.ReadAsStringAsync();
        var revokedBody = await revoked.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, expired.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, revoked.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", unknownBody);
        Assert.Equal(unknownBody, expiredBody);
        Assert.Equal(unknownBody, revokedBody);
        Assert.DoesNotContain(expiredLink.Token, expiredBody, StringComparison.Ordinal);
        Assert.DoesNotContain(revokedLink.Token, revokedBody, StringComparison.Ordinal);
        AssertSecurityHeaders(expired);

        using var mark = await PostMark(client, expiredLink.Token, "", MarkJson("blk_0123456789ab", 0, 1, "query", "No"));
        var markBody = await mark.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.NotFound, mark.StatusCode);
        Assert.Equal(unknownBody, markBody);
        Assert.Equal(0L, CountMarks(DatabasePath, expiredLink.EditionId));
    }

    /// <summary>
    /// A plaintext mark is refused. An encrypted mark is stored even when its anchor would not fit, because the server cannot see the plaintext.
    /// </summary>
    /// <remarks>
    /// Side effects: seals a draft and posts marks.
    /// </remarks>
    [Fact]
    public async Task Plaintext_marks_are_rejected_and_the_server_cannot_see_anchors()
    {
        const string canonical = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Hello"},{"caption":"Plate","id":"blk_abcdefabcdef","kind":"figure","page":1,"plate":"star"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Anchors","version":1}""";
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var sample = TestVault.SealOf(canonical);
        using var sealedResponse = await Seal(client, id, cookie, sample.RequestJson);
        var link = await ReadSeal(sealedResponse);

        // These checks run on plaintext the server never sees. They document what a reader would refuse locally.
        Assert.False(MarkRules.Fits(canonical, new MarkDraft("blk_000000000099", 0, 1, "query", "missed-anchor", null)));
        Assert.False(MarkRules.Fits(canonical, new MarkDraft("blk_0123456789ab", 0, 6, "query", "outside-anchor", null)));
        Assert.False(MarkRules.Fits(canonical, new MarkDraft("blk_abcdefabcdef", 0, 1, "query", "figure-anchor", null)));
        Assert.True(MarkRules.Fits(canonical, new MarkDraft("blk_0123456789ab", 0, 5, "query", "fitting-anchor", null)));
        Assert.True(MarkRules.Fits(canonical, new MarkDraft("blk_abcdefabcdef", 0, 0, "query", "figure-ok", null)));

        using var plaintext = await PostMark(client, link.Token, cookie, MarkJson("blk_000000000099", 0, 1, "query", "plaintext-mark-sentinel"));
        Assert.Equal(HttpStatusCode.BadRequest, plaintext.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", await plaintext.Content.ReadAsStringAsync());
        Assert.Equal(0L, CountMarks(DatabasePath, link.EditionId));

        var hidden = MarkJson("blk_000000000099", 0, 1, "query", "missed-anchor-sentinel");
        using var accepted = await PostMark(client, link.Token, "", TestVault.MarkEnvelope(hidden, sample.LinkKey));
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        var acceptedBody = await accepted.Content.ReadAsStringAsync();
        Assert.DoesNotContain("missed-anchor-sentinel", acceptedBody, StringComparison.Ordinal);
        using var parsed = JsonDocument.Parse(acceptedBody);
        Assert.Equal(hidden, TestVault.OpenLink(parsed.RootElement.GetProperty("envelope").GetRawText(), sample.LinkKey));
        Assert.Equal(1L, CountMarks(DatabasePath, link.EditionId));
        Assert.DoesNotContain("missed-anchor-sentinel", ReadMark(DatabasePath, link.EditionId).Body, StringComparison.Ordinal);
        AssertTextAbsent(DatabasePath, "missed-anchor-sentinel");
        AssertTextAbsent(DatabasePath, "plaintext-mark-sentinel");
    }

    /// <summary>
    /// Script in a mark is stored as ciphertext and returned as ciphertext. The owner can unwrap the link key and open the mark.
    /// </summary>
    /// <remarks>
    /// Side effects: seals a draft and posts one encrypted mark.
    /// </remarks>
    [Fact]
    public async Task Script_in_a_mark_is_stored_and_returned_as_text()
    {
        const string script = "<script>alert(1)</script>";
        const string canonical = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Hello"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Marks","version":1}""";
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var sample = TestVault.SealOf(canonical);
        using var sealedResponse = await Seal(client, id, cookie, sample.RequestJson);
        var link = await ReadSeal(sealedResponse);
        var markJson = MarkJson("blk_0123456789ab", 0, 5, "query", script);

        using var marked = await PostMark(client, link.Token, "", TestVault.MarkEnvelope(markJson, sample.LinkKey));
        var markedBody = await marked.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, marked.StatusCode);
        Assert.DoesNotContain(script, markedBody, StringComparison.Ordinal);
        Assert.DoesNotContain(link.ProofId, markedBody, StringComparison.Ordinal);
        Assert.DoesNotContain("proofId", markedBody, StringComparison.Ordinal);
        using (var parsed = JsonDocument.Parse(markedBody))
        {
            Assert.Equal(markJson, TestVault.OpenLink(parsed.RootElement.GetProperty("envelope").GetRawText(), sample.LinkKey));
            Assert.False(parsed.RootElement.TryGetProperty("proofId", out _));
            Assert.False(parsed.RootElement.TryGetProperty("body", out _));
        }

        var stored = ReadMark(DatabasePath, link.EditionId);
        Assert.DoesNotContain(script, stored.Body, StringComparison.Ordinal);
        Assert.Equal(link.ProofId, stored.ProofId);
        Assert.Equal("sealed", stored.Kind);
        Assert.Equal(markJson, TestVault.OpenLink(stored.Body, sample.LinkKey));

        using var proof = await GetProof(client, link.Token);
        var proofBody = await proof.Content.ReadAsStringAsync();
        Assert.DoesNotContain(script, proofBody, StringComparison.Ordinal);
        Assert.DoesNotContain(link.ProofId, proofBody, StringComparison.Ordinal);
        Assert.DoesNotContain("proofId", proofBody, StringComparison.Ordinal);
        using (var parsed = JsonDocument.Parse(proofBody))
        {
            Assert.Equal(markJson, TestVault.OpenLink(parsed.RootElement.GetProperty("marks")[0].GetProperty("envelope").GetRawText(), sample.LinkKey));
        }

        using var own = await GetMarks(client, link.EditionId, cookie);
        var ownBody = await own.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, own.StatusCode);
        Assert.DoesNotContain(script, ownBody, StringComparison.Ordinal);
        Assert.DoesNotContain(link.ProofId, ownBody, StringComparison.Ordinal);
        using (var parsed = JsonDocument.Parse(ownBody))
        {
            var recovered = TestVault.UnwrapLink(parsed.RootElement.GetProperty("linkWrap").GetRawText(), sample.Owner);
            Assert.Equal(sample.LinkKey, recovered);
            Assert.Equal(markJson, TestVault.OpenLink(parsed.RootElement.GetProperty("marks")[0].GetProperty("envelope").GetRawText(), recovered));
        }

        AssertTextAbsent(DatabasePath, script);

        using var wrong = await GetMarks(client, link.EditionId, DeskKey.Create());
        using var missing = await GetMarks(client, new string('b', 32), cookie);
        var wrongBody = await wrong.Content.ReadAsStringAsync();
        var missingBody = await missing.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.NotFound, wrong.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", wrongBody);
        Assert.Equal(wrongBody, missingBody);
    }

    /// <summary>
    /// A refused mark post still finishes the response with a Content-Length, and a later accepted mark is readable.
    /// </summary>
    /// <remarks>
    /// Side effects: seals a draft and posts marks with and without the request header.
    /// </remarks>
    [Fact]
    public async Task A_mark_post_finishes_its_response_when_the_body_is_refused()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var sample = TestVault.SealOf("""{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Hello"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Hello","version":1}""");
        using var sealedResponse = await Seal(client, id, cookie, sample.RequestJson);
        var link = await ReadSeal(sealedResponse);
        var mark = TestVault.MarkEnvelope(
            "{\"blockId\":\"blk_0123456789ab\",\"rangeStart\":0,\"rangeEnd\":5,\"kind\":\"query\",\"body\":\"A question\"}",
            sample.LinkKey);

        using var refused = await PostMark(client, link.Token, "", mark, requestHeader: false);
        var refusedBody = await refused.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", refusedBody);
        Assert.Equal(refusedBody.Length, refused.Content.Headers.ContentLength);

        using var accepted = await PostMark(client, link.Token, "", mark);
        var acceptedBody = await accepted.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        Assert.Equal(acceptedBody.Length, accepted.Content.Headers.ContentLength);
        using var parsed = JsonDocument.Parse(acceptedBody);
        Assert.Equal(
            "A question",
            TestVault.OpenLink(parsed.RootElement.GetProperty("envelope").GetRawText(), sample.LinkKey)
                .Contains("A question", StringComparison.Ordinal)
                ? "A question"
                : "");

        using var again = await GetProof(client, link.Token);
        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        Assert.Contains("\"marks\":[", await again.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }

    /// <summary>
    /// A stranger's desk cannot revoke a proof. The owner can, and a revoked token then matches an unknown token.
    /// </summary>
    /// <remarks>
    /// Side effects: seals a proof and revokes it.
    /// </remarks>
    [Fact]
    public async Task Wrong_desk_cannot_revoke()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        using var sealedResponse = await Seal(client, id, cookie, "{}");
        var link = await ReadSeal(sealedResponse);

        using var other = CreateClient();
        using var wrong = await Revoke(other, link.ProofId, DeskKey.Create());
        using var missing = await Revoke(client, new string('a', 32), cookie);
        var wrongBody = await wrong.Content.ReadAsStringAsync();
        var missingBody = await missing.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.NotFound, wrong.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", wrongBody);
        Assert.Equal(wrongBody, missingBody);
        Assert.DoesNotContain(link.Token, wrongBody, StringComparison.Ordinal);
        Assert.Null(ReadProofExpiry(DatabasePath, link.ProofId).RevokedAt);

        using var live = await GetProof(client, link.Token);
        Assert.Equal(HttpStatusCode.OK, live.StatusCode);

        using var revoked = await Revoke(client, link.ProofId, cookie);
        var revokedBody = await revoked.Content.ReadAsStringAsync();
        Assert.Equal("""{"revoked":true}""", revokedBody);
        Assert.DoesNotContain(link.Token, revokedBody, StringComparison.Ordinal);
        Assert.NotNull(ReadProofExpiry(DatabasePath, link.ProofId).RevokedAt);

        using var dead = await GetProof(client, link.Token);
        using var unknown = await GetProof(client, DeskKey.Create());
        var deadBody = await dead.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.NotFound, dead.StatusCode);
        Assert.Equal(await unknown.Content.ReadAsStringAsync(), deadBody);
        Assert.Equal("""{"error":"not_found"}""", deadBody);
    }

    /// <summary>
    /// Seal and mark without the request header write nothing. Days above 30 are refused; 30 days is accepted.
    /// </summary>
    /// <remarks>
    /// Side effects: creates a draft, attempts seals and a mark, and writes one 30-day edition.
    /// </remarks>
    [Fact]
    public async Task Seal_and_mark_without_the_request_header_write_nothing()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);

        using var bare = await Seal(client, id, cookie, "{}", requestHeader: false);
        Assert.Equal(HttpStatusCode.BadRequest, bare.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", await bare.Content.ReadAsStringAsync());
        Assert.False(bare.Headers.Contains("Set-Cookie"));
        Assert.Equal(0L, CountEditions(DatabasePath, id));

        using var tooLong = await Seal(client, id, cookie, """{"days":31}""");
        var tooLongBody = await tooLong.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", tooLongBody);
        Assert.DoesNotContain("SELECT", tooLongBody, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(0L, CountEditions(DatabasePath, id));

        using var month = await Seal(client, id, cookie, TestVault.AnonymousSeal(30));
        var link = await ReadSeal(month);
        Assert.Equal(1L, CountEditions(DatabasePath, id));
        var proof = ReadProofExpiry(DatabasePath, link.ProofId);
        Assert.Equal(TimeSpan.FromDays(30), ParseStamp(proof.ExpiresAt) - ParseStamp(proof.CreatedAt));

        using var mark = await PostMark(client, link.Token, "", MarkJson("blk_0123456789ab", 0, 1, "query", "No"), requestHeader: false);
        Assert.Equal(HttpStatusCode.BadRequest, mark.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", await mark.Content.ReadAsStringAsync());
        Assert.Equal(0L, CountMarks(DatabasePath, link.EditionId));
        AssertSecurityHeaders(bare);
    }

    /// <summary>
    /// Ten seals in the window succeed. The eleventh is too many and writes no extra edition.
    /// </summary>
    /// <remarks>
    /// Side effects: seals the same draft eleven times.
    /// </remarks>
    [Fact]
    public async Task The_eleventh_seal_in_the_window_is_rejected()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);

        for (var i = 0; i < 10; i++)
        {
            using var ok = await Seal(client, id, cookie, "{}");
            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        }

        Assert.Equal(10L, CountEditions(DatabasePath, id));
        using var blocked = await Seal(client, id, cookie, "{}");
        var body = await blocked.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Equal("""{"error":"too_many"}""", body);
        Assert.DoesNotContain("SELECT", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(cookie, body, StringComparison.Ordinal);
        Assert.Equal(10L, CountEditions(DatabasePath, id));
        AssertSecurityHeaders(blocked);
    }

    /// <summary>
    /// The proof log line uses the route template and does not contain the token, the desk cookie, or the plaintext.
    /// </summary>
    /// <remarks>
    /// Side effects: saves an encrypted draft, seals it, and fetches the proof.
    /// </remarks>
    [Fact]
    public async Task Proof_log_line_does_not_contain_the_token()
    {
        const string canonical = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"sentinel-for-logs"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Logs","version":1}""";
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var protectedDraft = TestVault.Protect(canonical);
        using var saved = await PutDraft(client, id, cookie, protectedDraft.Envelope);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.DoesNotContain("sentinel-for-logs", await saved.Content.ReadAsStringAsync(), StringComparison.Ordinal);
        using var sealedResponse = await Seal(client, id, cookie, TestVault.SealOf(canonical).RequestJson);
        var link = await ReadSeal(sealedResponse);
        AssertTextAbsent(DatabasePath, "sentinel-for-logs");

        using var proof = await GetProof(client, link.Token);
        Assert.Equal(HttpStatusCode.OK, proof.StatusCode);

        var seenTemplate = false;
        foreach (var line in _factory.Capture.Lines)
        {
            Assert.DoesNotContain(link.Token, line, StringComparison.Ordinal);
            Assert.DoesNotContain(cookie, line, StringComparison.Ordinal);
            Assert.DoesNotContain("sentinel-for-logs", line, StringComparison.Ordinal);
            if (line.Contains("GET /p/{token}", StringComparison.Ordinal))
            {
                seenTemplate = true;
            }
        }

        Assert.True(seenTemplate);
    }

    /// <summary>
    /// POST a seal. An empty object body is replaced with an anonymous seal so older tests can still post <c>{}</c>.
    /// </summary>
    /// <param name="client">The HTTP client.</param>
    /// <param name="id">The draft id.</param>
    /// <param name="cookie">The desk cookie, or empty to omit it.</param>
    /// <param name="json">The seal body, <c>{}</c> for an anonymous seal, or null for no body.</param>
    /// <param name="requestHeader">True to send <c>X-Quoin-Request</c>.</param>
    /// <returns>The HTTP response. The caller disposes it.</returns>
    private static async Task<HttpResponseMessage> Seal(
        HttpClient client,
        string id,
        string cookie,
        string? json,
        bool requestHeader = true)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/drafts/" + id + "/seal");
        if (requestHeader)
        {
            request.Headers.Add("X-Quoin-Request", "1");
        }

        if (cookie.Length > 0)
        {
            request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        }

        if (json == "{}")
        {
            json = TestVault.AnonymousSeal();
        }

        if (json is not null)
        {
            request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        }

        return await client.SendAsync(request);
    }

    /// <summary>
    /// GET a proof by its raw token. No cookie is sent; the token is the bearer secret.
    /// </summary>
    /// <param name="client">The HTTP client.</param>
    /// <param name="token">The raw proof token from the seal response.</param>
    /// <returns>The HTTP response. The caller disposes it.</returns>
    private static async Task<HttpResponseMessage> GetProof(HttpClient client, string token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/p/" + token);
        return await client.SendAsync(request);
    }

    /// <summary>
    /// GET the owner's marks for an edition.
    /// </summary>
    /// <param name="client">The HTTP client.</param>
    /// <param name="editionId">The edition id.</param>
    /// <param name="cookie">The desk cookie.</param>
    /// <returns>The HTTP response. The caller disposes it.</returns>
    private static async Task<HttpResponseMessage> GetMarks(HttpClient client, string editionId, string cookie)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/editions/" + editionId + "/marks");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        return await client.SendAsync(request);
    }

    /// <summary>
    /// POST a revoke for one proof.
    /// </summary>
    /// <param name="client">The HTTP client.</param>
    /// <param name="proofId">The proof id.</param>
    /// <param name="cookie">The desk cookie, or empty to omit it.</param>
    /// <param name="requestHeader">True to send <c>X-Quoin-Request</c>.</param>
    /// <returns>The HTTP response. The caller disposes it.</returns>
    private static async Task<HttpResponseMessage> Revoke(HttpClient client, string proofId, string cookie, bool requestHeader = true)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/proofs/" + proofId + "/revoke");
        if (requestHeader)
        {
            request.Headers.Add("X-Quoin-Request", "1");
        }

        if (cookie.Length > 0)
        {
            request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        }

        return await client.SendAsync(request);
    }

    /// <summary>
    /// POST a mark against a proof token.
    /// </summary>
    /// <param name="client">The HTTP client.</param>
    /// <param name="token">The raw proof token.</param>
    /// <param name="cookie">The desk cookie, or empty to omit it.</param>
    /// <param name="json">The mark body, plaintext or encrypted.</param>
    /// <param name="requestHeader">True to send <c>X-Quoin-Request</c>.</param>
    /// <returns>The HTTP response. The caller disposes it.</returns>
    private static async Task<HttpResponseMessage> PostMark(
        HttpClient client,
        string token,
        string cookie,
        string json,
        bool requestHeader = true)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/p/" + token + "/marks");
        if (requestHeader)
        {
            request.Headers.Add("X-Quoin-Request", "1");
        }

        if (cookie.Length > 0)
        {
            request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        }

        request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        return await client.SendAsync(request);
    }

    /// <summary>
    /// POST a second draft on an existing desk cookie.
    /// </summary>
    /// <param name="client">The HTTP client.</param>
    /// <param name="cookie">The desk cookie.</param>
    /// <returns>The HTTP response. The caller disposes it.</returns>
    private static async Task<HttpResponseMessage> PostDraftWithCookie(HttpClient client, string cookie)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/drafts");
        request.Headers.Add("X-Quoin-Request", "1");
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        request.Content = new StringContent(TestVault.OpaqueDraft(), Encoding.UTF8, "application/json");
        return await client.SendAsync(request);
    }

    /// <summary>
    /// Build plaintext mark JSON.
    /// </summary>
    /// <param name="blockId">The block the mark sits on.</param>
    /// <param name="start">Range start.</param>
    /// <param name="end">Range end.</param>
    /// <param name="kind">Mark kind.</param>
    /// <param name="body">Mark body text.</param>
    /// <returns>The mark JSON.</returns>
    private static string MarkJson(string blockId, int start, int end, string kind, string body)
    {
        return "{\"blockId\":\"" + blockId + "\",\"rangeStart\":" + start.ToString(CultureInfo.InvariantCulture)
            + ",\"rangeEnd\":" + end.ToString(CultureInfo.InvariantCulture)
            + ",\"kind\":\"" + kind + "\",\"body\":\"" + body + "\"}";
    }

    /// <summary>
    /// Fields read from a successful seal response.
    /// </summary>
    /// <param name="EditionId">The 32-hex edition id.</param>
    /// <param name="ProofId">The 32-hex proof id.</param>
    /// <param name="ContentHash">The 64-hex content hash.</param>
    /// <param name="Token">The raw proof token. Stored only as a hash.</param>
    /// <param name="ExpiresAt">The proof expiry stamp.</param>
    /// <param name="Json">The raw response body.</param>
    private sealed record SealBody(string EditionId, string ProofId, string ContentHash, string Token, string ExpiresAt, string Json);

    /// <summary>
    /// Parse a seal response and check the token and id shapes.
    /// </summary>
    /// <param name="response">The seal response. Must be 200.</param>
    /// <returns>The parsed seal fields.</returns>
    private static async Task<SealBody> ReadSeal(HttpResponseMessage response)
    {
        var json = await response.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        var token = root.GetProperty("token").GetString();
        Assert.NotNull(token);
        Assert.True(DeskKey.LooksLikeKey(token));
        var editionId = root.GetProperty("editionId").GetString();
        var proofId = root.GetProperty("proofId").GetString();
        var hash = root.GetProperty("contentHash").GetString();
        var expires = root.GetProperty("expiresAt").GetString();
        Assert.NotNull(editionId);
        Assert.NotNull(proofId);
        Assert.NotNull(hash);
        Assert.NotNull(expires);
        Assert.Matches("^[0-9a-f]{32}$", editionId);
        Assert.Matches("^[0-9a-f]{32}$", proofId);
        Assert.Matches("^[0-9a-f]{64}$", hash);
        return new SealBody(editionId, proofId, hash, token, expires, json);
    }

    /// <summary>
    /// One editions row as stored.
    /// </summary>
    /// <param name="Id">Edition id.</param>
    /// <param name="DraftId">Draft id, or null after the draft is deleted.</param>
    /// <param name="OwnerHash">Owner key hash.</param>
    /// <param name="ContentHash">Content hash of the sealed plaintext.</param>
    /// <param name="Document">The stored link envelope.</param>
    /// <param name="PageCount">Page count.</param>
    /// <param name="Thickness">Sheet thickness.</param>
    /// <param name="SealedAt">Seal stamp.</param>
    /// <param name="LinkWrap">The wrap that lets the owner recover the link key.</param>
    private sealed record EditionRecord(
        string Id,
        string? DraftId,
        string OwnerHash,
        string ContentHash,
        string Document,
        long PageCount,
        double Thickness,
        string SealedAt,
        string LinkWrap);

    /// <summary>
    /// Read one editions row.
    /// </summary>
    /// <param name="databasePath">The sqlite file.</param>
    /// <param name="editionId">The edition id.</param>
    /// <returns>The edition record.</returns>
    private static EditionRecord ReadEdition(string databasePath, string editionId)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT id, draft_id, owner_key_hash, content_hash, document_json,
                   page_count, thickness_mm, sealed_at, link_wrap
            FROM editions
            WHERE id = $id;
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = editionId;
        using var reader = command.ExecuteReader();
        Assert.True(reader.Read());
        return new EditionRecord(
            reader.GetString(0),
            reader.IsDBNull(1) ? null : reader.GetString(1),
            reader.GetString(2),
            reader.GetString(3),
            reader.GetString(4),
            reader.GetInt64(5),
            reader.GetDouble(6),
            reader.GetString(7),
            reader.GetString(8));
    }

    /// <summary>
    /// Proof token hash, revoke stamp, and the two lifetime stamps.
    /// </summary>
    /// <param name="TokenHash">SHA-256 of the proof token.</param>
    /// <param name="RevokedAt">Revoke stamp, or null while the proof is live.</param>
    /// <param name="ExpiresAt">Expiry stamp.</param>
    /// <param name="CreatedAt">Creation stamp.</param>
    private sealed record ProofRow(string TokenHash, string? RevokedAt, string ExpiresAt, string CreatedAt);

    /// <summary>
    /// Read one proofs row by proof id.
    /// </summary>
    /// <param name="databasePath">The sqlite file.</param>
    /// <param name="proofId">The proof id.</param>
    /// <returns>The proof row.</returns>
    private static ProofRow ReadProofExpiry(string databasePath, string proofId)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT token_hash, revoked_at, expires_at, created_at
            FROM proofs
            WHERE id = $id;
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = proofId;
        using var reader = command.ExecuteReader();
        Assert.True(reader.Read());
        return new ProofRow(
            reader.GetString(0),
            reader.IsDBNull(1) ? null : reader.GetString(1),
            reader.GetString(2),
            reader.GetString(3));
    }

    /// <summary>
    /// One stored mark: proof id, kind, and body.
    /// </summary>
    /// <param name="ProofId">The proof that wrote the mark.</param>
    /// <param name="Kind">The stored kind, <c>sealed</c> for an encrypted mark.</param>
    /// <param name="Body">The stored body, ciphertext for a sealed mark.</param>
    private sealed record StoredMark(string ProofId, string Kind, string Body);

    /// <summary>
    /// Read the first mark on an edition.
    /// </summary>
    /// <param name="databasePath">The sqlite file.</param>
    /// <param name="editionId">The edition id.</param>
    /// <returns>The stored mark.</returns>
    private static StoredMark ReadMark(string databasePath, string editionId)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT proof_id, kind, body
            FROM marks
            WHERE edition_id = $id;
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = editionId;
        using var reader = command.ExecuteReader();
        Assert.True(reader.Read());
        return new StoredMark(reader.GetString(0), reader.GetString(1), reader.GetString(2));
    }

    /// <summary>
    /// Count editions that still point at a draft.
    /// </summary>
    /// <param name="databasePath">The sqlite file.</param>
    /// <param name="draftId">The draft id.</param>
    /// <returns>The edition count.</returns>
    private static long CountEditions(string databasePath, string draftId)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT COUNT(*) FROM editions WHERE draft_id = $id;";
        command.Parameters.Add("$id", SqliteType.Text).Value = draftId;
        return Convert.ToInt64(command.ExecuteScalar());
    }

    /// <summary>
    /// Count marks on an edition.
    /// </summary>
    /// <param name="databasePath">The sqlite file.</param>
    /// <param name="editionId">The edition id.</param>
    /// <returns>The mark count.</returns>
    private static long CountMarks(string databasePath, string editionId)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT COUNT(*) FROM marks WHERE edition_id = $id;";
        command.Parameters.Add("$id", SqliteType.Text).Value = editionId;
        return Convert.ToInt64(command.ExecuteScalar());
    }

    /// <summary>
    /// Move a proof's expiry into the past so the next read treats it as expired.
    /// </summary>
    /// <param name="databasePath">The sqlite file.</param>
    /// <param name="token">The raw proof token. The row is found by its hash.</param>
    /// <remarks>
    /// Side effects: updates one proofs row.
    /// </remarks>
    private static void ExpireProof(string databasePath, string token)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = """
            UPDATE proofs
            SET expires_at = '2000-01-01T00:00:00Z'
            WHERE token_hash = $hash;
            """;
        command.Parameters.Add("$hash", SqliteType.Text).Value = DeskKey.Hash(token);
        Assert.Equal(1, command.ExecuteNonQuery());
    }

    /// <summary>
    /// Run an edition UPDATE that the immutability trigger must refuse.
    /// </summary>
    /// <param name="databasePath">The sqlite file.</param>
    /// <param name="sql">The UPDATE statement, with <c>$value</c> and <c>$id</c>.</param>
    /// <param name="editionId">The edition id.</param>
    /// <param name="value">The value bound to <c>$value</c>.</param>
    /// <remarks>
    /// Side effects: attempts a write that must throw. The edition row stays unchanged.
    /// </remarks>
    private static void RejectEditionWrite(string databasePath, string sql, string editionId, object value)
    {
        using var connection = OpenDb(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = sql;
        var type = value switch
        {
            long => SqliteType.Integer,
            double => SqliteType.Real,
            _ => SqliteType.Text
        };
        command.Parameters.Add("$value", type).Value = value;
        command.Parameters.Add("$id", SqliteType.Text).Value = editionId;
        var error = Assert.Throws<SqliteException>(() => command.ExecuteNonQuery());
        Assert.Contains("edition_immutable", error.Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// Open the factory database with foreign keys on.
    /// </summary>
    /// <param name="databasePath">The sqlite file.</param>
    /// <returns>An open connection. The caller disposes it.</returns>
    private static SqliteConnection OpenDb(string databasePath)
    {
        var connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = databasePath,
            Mode = SqliteOpenMode.ReadWrite,
            ForeignKeys = true
        }.ToString());
        connection.Open();
        using var foreignKeys = connection.CreateCommand();
        foreignKeys.CommandText = "PRAGMA foreign_keys = ON;";
        foreignKeys.ExecuteNonQuery();
        return connection;
    }

    /// <summary>
    /// Assert that a table's columns match <paramref name="expected"/> in cid order.
    /// </summary>
    /// <param name="connection">An open connection.</param>
    /// <param name="table">One of the known table names.</param>
    /// <param name="expected">The expected column names, in order.</param>
    /// <exception cref="InvalidOperationException">Thrown when <paramref name="table"/> is not a known name.</exception>
    private static void AssertColumns(SqliteConnection connection, string table, params string[] expected)
    {
        using var command = connection.CreateCommand();
        command.CommandText = table switch
        {
            "editions" => "SELECT name FROM pragma_table_info('editions') ORDER BY cid;",
            "proofs" => "SELECT name FROM pragma_table_info('proofs') ORDER BY cid;",
            "marks" => "SELECT name FROM pragma_table_info('marks') ORDER BY cid;",
            "credentials" => "SELECT name FROM pragma_table_info('credentials') ORDER BY cid;",
            "sessions" => "SELECT name FROM pragma_table_info('sessions') ORDER BY cid;",
            _ => throw new InvalidOperationException("Unknown table.")
        };
        using var reader = command.ExecuteReader();
        var names = new List<string>();
        while (reader.Read())
        {
            names.Add(reader.GetString(0));
        }

        Assert.Equal(expected, names);
    }

    /// <summary>
    /// Read the CREATE TABLE SQL for a table.
    /// </summary>
    /// <param name="connection">An open connection.</param>
    /// <param name="table">The table name.</param>
    /// <returns>The stored CREATE TABLE text.</returns>
    private static string TableSql(SqliteConnection connection, string table)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = $name;";
        command.Parameters.Add("$name", SqliteType.Text).Value = table;
        var sql = command.ExecuteScalar() as string;
        Assert.NotNull(sql);
        return sql;
    }

    /// <summary>
    /// Parse a UTC stamp in the form the stores write.
    /// </summary>
    /// <param name="value">A stamp such as <c>2026-01-01T00:00:00Z</c>.</param>
    /// <returns>The UTC DateTime.</returns>
    private static DateTime ParseStamp(string value)
    {
        return DateTime.ParseExact(
            value,
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            CultureInfo.InvariantCulture,
            DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal);
    }
}
