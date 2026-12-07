using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Quoin.Tests;

public sealed partial class ShellTests : IClassFixture<ApiFactory>
{
    private readonly ApiFactory _factory;

    public ShellTests(ApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Wrong_desk_gets_the_same_not_found_body_as_a_missing_draft()
    {
        using var owner = CreateClient();
        using var created = await PostDraft(owner);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);

        using var read = new HttpRequestMessage(HttpMethod.Get, "/drafts/" + id);
        read.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        var own = await owner.SendAsync(read);
        Assert.Equal(HttpStatusCode.OK, own.StatusCode);

        using var missingRequest = new HttpRequestMessage(HttpMethod.Get, "/drafts/" + new string('a', 32));
        missingRequest.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        var missing = await owner.SendAsync(missingRequest);

        using var other = CreateClient();
        using var wrongRequest = new HttpRequestMessage(HttpMethod.Get, "/drafts/" + id);
        wrongRequest.Headers.Add("Cookie", DeskKey.CookieName + "=" + DeskKey.Create());
        var wrong = await other.SendAsync(wrongRequest);

        using var noCookie = CreateClient();
        var absent = await noCookie.GetAsync("/drafts/" + id);

        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, wrong.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, absent.StatusCode);

        var missingBody = await missing.Content.ReadAsStringAsync();
        var wrongBody = await wrong.Content.ReadAsStringAsync();
        var absentBody = await absent.Content.ReadAsStringAsync();
        Assert.Equal("""{"error":"not_found"}""", missingBody);
        Assert.Equal(missingBody, wrongBody);
        Assert.Equal(missingBody, absentBody);
        Assert.DoesNotContain(id, wrongBody, StringComparison.Ordinal);
        AssertSecurityHeaders(wrong);
    }

    [Fact]
    public async Task Security_headers_are_present()
    {
        using var client = CreateClient();
        var response = await client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("ok", await response.Content.ReadAsStringAsync());
        AssertSecurityHeaders(response);
    }

    [Fact]
    public async Task Post_without_request_header_is_rejected()
    {
        using var client = CreateClient();
        var response = await client.PostAsync("/drafts", content: null);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", await response.Content.ReadAsStringAsync());
        Assert.False(response.Headers.Contains("Set-Cookie"));
        AssertSecurityHeaders(response);
    }

    [Fact]
    public async Task Desk_cookie_is_not_stored_in_sqlite()
    {
        using var client = CreateClient();
        using var first = await PostDraft(client);
        var cookie = RequireCookie(first);
        var firstId = await ReadId(first);

        using var secondRequest = new HttpRequestMessage(HttpMethod.Post, "/drafts");
        secondRequest.Headers.Add("X-Quoin-Request", "1");
        secondRequest.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        secondRequest.Content = new StringContent(TestVault.OpaqueDraft(), Encoding.UTF8, "application/json");
        var second = await client.SendAsync(secondRequest);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.False(second.Headers.Contains("Set-Cookie"));
        var secondId = await ReadId(second);

        var store = _factory.Services.GetRequiredService<DraftStore>();
        Assert.StartsWith(Path.GetTempPath(), store.DatabasePath, StringComparison.OrdinalIgnoreCase);
        AssertHashes(store.DatabasePath, cookie, firstId, secondId);
        AssertCookieAbsentFromFiles(store.DatabasePath, cookie);

        var logged = string.Join('\n', _factory.Capture.Lines);
        Assert.DoesNotContain(cookie, logged, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Valid_document_with_a_figure_round_trips_in_canonical_form()
    {
        const string input = """
            {
              "title": "Field notes",
              "version": 1,
              "thicknessMm": 0.12,
              "runningHead": "Head",
              "pageCount": 8,
              "blocks": [
                { "text": "Say \"hello\"", "page": 1, "kind": "paragraph", "id": "blk_abcdefabcdef" },
                { "plate": "star", "page": 2, "kind": "figure", "id": "blk_0123456789ab", "caption": "North star" },
                { "text": "On the stone", "page": 1, "kind": "title", "id": "blk_fedcba987654" }
              ]
            }
            """;
        const string expected = """{"blocks":[{"id":"blk_abcdefabcdef","kind":"paragraph","page":1,"text":"Say \"hello\""},{"caption":"North star","id":"blk_0123456789ab","kind":"figure","page":2,"plate":"star"},{"id":"blk_fedcba987654","kind":"title","page":1,"text":"On the stone"}],"pageCount":8,"runningHead":"Head","thicknessMm":0.12,"title":"Field notes","version":1}""";
        Assert.True(DocumentJson.TryCanonicalize(input, out var canonical, out var title));
        Assert.Equal("Field notes", title);
        Assert.Equal(expected, canonical);

        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var before = ReadSnapshot(DatabasePath, id);
        using var rejected = await PutDraft(client, id, cookie, expected);
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.Equal(before, ReadSnapshot(DatabasePath, id));
        AssertTextAbsent(DatabasePath, "Field notes");
        AssertTextAbsent(DatabasePath, "North star");

        var protectedDraft = TestVault.Protect(expected);
        using var saved = await PutDraft(client, id, cookie, protectedDraft.Envelope);
        var savedBody = await saved.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.DoesNotContain("Field notes", savedBody, StringComparison.Ordinal);
        Assert.DoesNotContain("North star", savedBody, StringComparison.Ordinal);
        Assert.DoesNotContain("Say \\\"hello\\\"", savedBody, StringComparison.Ordinal);
        using var parsed = JsonDocument.Parse(savedBody);
        Assert.Equal(expected, TestVault.OpenDraft(parsed.RootElement.GetProperty("envelope").GetRawText(), protectedDraft.Owner));
        var stored = ReadSnapshot(DatabasePath, id);
        Assert.Equal("", stored.Title);
        Assert.Equal(protectedDraft.Envelope, stored.Document);
        AssertTextAbsent(DatabasePath, "Field notes");
        AssertTextAbsent(DatabasePath, "Say \"hello\"");
        AssertSecurityHeaders(saved);
    }

    [Fact]
    public async Task Each_named_plate_is_accepted()
    {
        string? last = null;
        foreach (var plate in new[] { "star", "hairline", "register", "fist", "rule", "corner" })
        {
            var json = "{\"blocks\":[{\"caption\":\"Mark\",\"id\":\"blk_0123456789ab\",\"kind\":\"figure\",\"page\":1,\"plate\":\""
                + plate
                + "\"}],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\"Plates\",\"version\":1}";
            Assert.True(DocumentJson.TryCanonicalize(json, out var canonical, out var title));
            Assert.Equal("Plates", title);
            Assert.Contains("\"plate\":\"" + plate + "\"", canonical, StringComparison.Ordinal);
            last = canonical;
        }

        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var protectedDraft = TestVault.Protect(last!);
        using var saved = await PutDraft(client, id, cookie, protectedDraft.Envelope);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.DoesNotContain("corner", ReadSnapshot(DatabasePath, id).Document, StringComparison.Ordinal);
        Assert.Equal("", ReadSnapshot(DatabasePath, id).Title);
        AssertTextAbsent(DatabasePath, "Plates");
    }

    [Fact]
    public async Task Html_looking_text_is_stored_and_returned_unchanged()
    {
        const string script = "<script>alert(1)</script>";
        const string input = """
            {"version":1,"title":"<script>alert(1)</script>","runningHead":"<i>x</i>","pageCount":4,"thicknessMm":0.08,"blocks":[{"text":"<script>alert(1)</script>","page":1,"kind":"paragraph","id":"blk_aabbccddeeff"},{"plate":"fist","caption":"<b>cap</b>","page":1,"kind":"figure","id":"blk_112233445566"}]}
            """;
        const string expected = """{"blocks":[{"id":"blk_aabbccddeeff","kind":"paragraph","page":1,"text":"<script>alert(1)</script>"},{"caption":"<b>cap</b>","id":"blk_112233445566","kind":"figure","page":1,"plate":"fist"}],"pageCount":4,"runningHead":"<i>x</i>","thicknessMm":0.08,"title":"<script>alert(1)</script>","version":1}""";
        Assert.True(DocumentJson.TryCanonicalize(input, out var canonical, out var title));
        Assert.Equal(script, title);
        Assert.Equal(expected, canonical);
        Assert.DoesNotContain("\\u003c", canonical, StringComparison.OrdinalIgnoreCase);

        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var protectedDraft = TestVault.Protect(expected);
        using var saved = await PutDraft(client, id, cookie, protectedDraft.Envelope);
        var savedBody = await saved.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.DoesNotContain(script, savedBody, StringComparison.Ordinal);
        Assert.DoesNotContain("<i>x</i>", savedBody, StringComparison.Ordinal);
        using var parsed = JsonDocument.Parse(savedBody);
        var opened = TestVault.OpenDraft(parsed.RootElement.GetProperty("envelope").GetRawText(), protectedDraft.Owner);
        Assert.Equal(expected, opened);
        Assert.Equal("", ReadSnapshot(DatabasePath, id).Title);
        AssertTextAbsent(DatabasePath, script);
        AssertTextAbsent(DatabasePath, "<i>x</i>");
    }

    [Fact]
    public async Task Oversized_json_is_rejected_and_writes_nothing()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);

        var json = new StringBuilder();
        json.Append("{\"blocks\":[");
        for (var i = 0; i < 64; i++)
        {
            if (i > 0)
            {
                json.Append(',');
            }

            json.Append("{\"id\":\"blk_").Append(i.ToString("x12"))
                .Append("\",\"kind\":\"paragraph\",\"page\":1,\"text\":\"")
                .Append(new string('a', 1200)).Append("\"}");
        }

        json.Append("],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\"Too big\",\"version\":1}");
        var body = json.ToString();
        Assert.True(Encoding.UTF8.GetByteCount(body) > DocumentJson.MaxBytes);
        await AssertRejected(client, id, cookie, body);
    }

    [Fact]
    public async Task Bad_page_is_rejected_and_writes_nothing()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        const string json = """
            {"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":9,"text":"No"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Nope","version":1}
            """;
        await AssertRejected(client, id, cookie, json);
    }

    [Fact]
    public async Task Unknown_plate_is_rejected_and_writes_nothing()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        const string json = """
            {"blocks":[{"caption":"No","id":"blk_0123456789ab","kind":"figure","page":1,"plate":"comet"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Nope","version":1}
            """;
        await AssertRejected(client, id, cookie, json);
    }

    [Fact]
    public async Task Other_invalid_documents_are_rejected_and_write_nothing()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var title = new string('t', 121);
        var head = new string('h', 41);
        var text = new string('p', 8001);
        var caption = new string('c', 81);
        var blockTitle = new string('b', 81);
        var many = new StringBuilder();
        many.Append("{\"blocks\":[");
        for (var i = 0; i < 65; i++)
        {
            if (i > 0)
            {
                many.Append(',');
            }

            many.Append("{\"id\":\"blk_").Append(i.ToString("x12"))
                .Append("\",\"kind\":\"paragraph\",\"page\":1,\"text\":\"x\"}");
        }

        many.Append("],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\"\",\"version\":1}");

        string[] cases =
        [
            """{"blocks":[],"pageCount":6,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[],"pageCount":12,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":2}""",
            """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":"1"}""",
            """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.07,"title":"","version":1}""",
            """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.079,"title":"","version":1}""",
            """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.31,"title":"","version":1}""",
            """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":"0.1","title":"","version":1}""",
            """{"blocks":[],"creep":1,"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.1,"version":1}""",
            """{"blocks":[{"id":"blk_0123456789ab","kind":"heading","page":1,"text":"No"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[{"id":"blk_0123456789AB","kind":"paragraph","page":1,"text":"No"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[{"id":"blk_0123456789a","kind":"paragraph","page":1,"text":"No"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"A"},{"id":"blk_0123456789ab","kind":"paragraph","page":2,"text":"B"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":0,"text":"No"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"No","align":"left"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[],"blocks":[],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            "{\"blocks\":[],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\"" + title + "\",\"version\":1}",
            "{\"blocks\":[],\"pageCount\":8,\"runningHead\":\"" + head + "\",\"thicknessMm\":0.1,\"title\":\"\",\"version\":1}",
            "{\"blocks\":[{\"id\":\"blk_0123456789ab\",\"kind\":\"paragraph\",\"page\":1,\"text\":\"" + text + "\"}],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\"\",\"version\":1}",
            "{\"blocks\":[{\"id\":\"blk_0123456789ab\",\"kind\":\"title\",\"page\":1,\"text\":\"" + blockTitle + "\"}],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\"\",\"version\":1}",
            "{\"blocks\":[{\"caption\":\"" + caption + "\",\"id\":\"blk_0123456789ab\",\"kind\":\"figure\",\"page\":1,\"plate\":\"rule\"}],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\"\",\"version\":1}",
            many.ToString(),
            "",
            "{",
        ];

        foreach (var json in cases)
        {
            await AssertRejected(client, id, cookie, json);
        }
    }

    [Fact]
    public Task Boundary_values_are_stored()
    {
        var title = new string('T', 120);
        var head = new string('H', 40);
        var paragraph = new string('P', 8000);
        var blockTitle = new string('B', 80);
        var caption = new string('C', 80);
        var json = "{\"blocks\":["
            + "{\"id\":\"blk_000000000001\",\"kind\":\"title\",\"page\":16,\"text\":\"" + blockTitle + "\"},"
            + "{\"id\":\"blk_000000000002\",\"kind\":\"paragraph\",\"page\":16,\"text\":\"" + paragraph + "\"},"
            + "{\"caption\":\"" + caption + "\",\"id\":\"blk_000000000003\",\"kind\":\"figure\",\"page\":16,\"plate\":\"corner\"}"
            + "],\"pageCount\":16,\"runningHead\":\"" + head + "\",\"thicknessMm\":0.30,\"title\":\"" + title + "\",\"version\":1}";

        Assert.True(DocumentJson.TryCanonicalize(json, out var stored, out var storedTitle));
        Assert.Equal(title, storedTitle);
        Assert.Contains("\"thicknessMm\":0.3,", stored, StringComparison.Ordinal);
        Assert.DoesNotContain("0.30", stored, StringComparison.Ordinal);
        using var parsed = JsonDocument.Parse(stored);
        var root = parsed.RootElement;
        Assert.Equal(16, root.GetProperty("pageCount").GetInt32());
        Assert.Equal(120, root.GetProperty("title").GetString()!.Length);
        Assert.Equal(40, root.GetProperty("runningHead").GetString()!.Length);
        Assert.Equal(80, root.GetProperty("blocks")[0].GetProperty("text").GetString()!.Length);
        Assert.Equal(8000, root.GetProperty("blocks")[1].GetProperty("text").GetString()!.Length);
        Assert.Equal(80, root.GetProperty("blocks")[2].GetProperty("caption").GetString()!.Length);
        Assert.Equal(16, root.GetProperty("blocks")[2].GetProperty("page").GetInt32());

        var many = new StringBuilder();
        many.Append("{\"blocks\":[");
        for (var i = 0; i < 64; i++)
        {
            if (i > 0)
            {
                many.Append(',');
            }

            many.Append("{\"id\":\"blk_").Append(i.ToString("x12"))
                .Append("\",\"kind\":\"paragraph\",\"page\":1,\"text\":\"\"}");
        }

        many.Append("],\"pageCount\":4,\"runningHead\":\"\",\"thicknessMm\":0.08,\"title\":\"\",\"version\":1}");
        Assert.True(DocumentJson.TryCanonicalize(many.ToString(), out var fullStored, out _));
        Assert.Contains("\"thicknessMm\":0.08,", fullStored, StringComparison.Ordinal);
        Assert.Equal(64, CountOf(fullStored, "\"kind\":\"paragraph\""));
        return Task.CompletedTask;
    }

    [Fact]
    public async Task Wrong_desk_cannot_save()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        const string json = """
            {"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Hidden"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Stolen","version":1}
            """;
        var before = ReadSnapshot(DatabasePath, id);

        using var wrongClient = CreateClient();
        using var wrong = await PutDraft(wrongClient, id, DeskKey.Create(), json);
        var wrongBody = await wrong.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.NotFound, wrong.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", wrongBody);

        using var missing = await PutDraft(client, new string('c', 32), cookie, json);
        var missingBody = await missing.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal(wrongBody, missingBody);
        Assert.Equal(before, ReadSnapshot(DatabasePath, id));
        Assert.DoesNotContain("Stolen", wrongBody, StringComparison.Ordinal);
        Assert.DoesNotContain(id, wrongBody, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Save_without_request_header_writes_nothing()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        const string json = """
            {"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Nope"}],"pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Nope","version":1}
            """;
        var before = ReadSnapshot(DatabasePath, id);
        using var response = await PutDraft(client, id, cookie, json, requestHeader: false);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", body);
        Assert.False(response.Headers.Contains("Set-Cookie"));
        Assert.Equal(before, ReadSnapshot(DatabasePath, id));
        AssertSecurityHeaders(response);
    }

    [Fact]
    public async Task List_without_a_cookie_is_not_found_and_creates_nothing()
    {
        using var client = CreateClient();
        var before = CountDrafts(DatabasePath);
        using (var response = await GetDraftList(client, null))
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Equal("""{"error":"not_found"}""", await response.Content.ReadAsStringAsync());
            Assert.False(response.Headers.Contains("Set-Cookie"));
            AssertSecurityHeaders(response);
        }

        using var malformed = new HttpRequestMessage(HttpMethod.Get, "/drafts");
        malformed.Headers.Add("Cookie", DeskKey.CookieName + "=not-a-key");
        var rejected = await client.SendAsync(malformed);
        Assert.Equal(HttpStatusCode.NotFound, rejected.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", await rejected.Content.ReadAsStringAsync());
        Assert.False(rejected.Headers.Contains("Set-Cookie"));
        Assert.Equal(before, CountDrafts(DatabasePath));
    }

    [Fact]
    public async Task Desk_list_is_ids_and_titles_for_that_desk_only()
    {
        using var owner = CreateClient();
        string cookie;
        string olderA;
        string olderB;
        string newer;
        using (var created = await PostDraft(owner))
        {
            cookie = RequireCookie(created);
            olderA = await ReadId(created);
        }

        using (var created = await PostDraft(owner, cookie))
        {
            Assert.False(created.Headers.Contains("Set-Cookie"));
            olderB = await ReadId(created);
        }

        using (var created = await PostDraft(owner, cookie))
        {
            newer = await ReadId(created);
        }

        using var otherClient = CreateClient();
        string otherCookie;
        string otherId;
        using (var created = await PostDraft(otherClient))
        {
            otherCookie = RequireCookie(created);
            otherId = await ReadId(created);
        }

        const string alphaText = "alpha-paragraph-sentinel";
        const string bravoText = "bravo-paragraph-sentinel";
        const string newerText = "newer-paragraph-sentinel";
        const string otherText = "other-paragraph-sentinel";
        var alpha = TestVault.Protect(Sheet("Alpha title", alphaText));
        var bravo = TestVault.Protect(Sheet("Bravo title", bravoText));
        var newerSheet = TestVault.Protect(Sheet("Newer title", newerText));
        var otherSheet = TestVault.Protect(Sheet("Other desk title", otherText));
        using (var saved = await PutDraft(owner, olderA, cookie, alpha.Envelope))
        {
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }

        using (var saved = await PutDraft(owner, olderB, cookie, bravo.Envelope))
        {
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }

        using (var saved = await PutDraft(owner, newer, cookie, newerSheet.Envelope))
        {
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }

        using (var saved = await PutDraft(otherClient, otherId, otherCookie, otherSheet.Envelope))
        {
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }

        SetUpdatedAt(DatabasePath, newer, "2020-01-03T00:00:00Z");
        SetUpdatedAt(DatabasePath, olderA, "2020-01-01T00:00:00Z");
        SetUpdatedAt(DatabasePath, olderB, "2020-01-01T00:00:00Z");

        using var listed = await GetDraftList(owner, cookie);
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        Assert.False(listed.Headers.Contains("Set-Cookie"));
        var body = await listed.Content.ReadAsStringAsync();
        Assert.DoesNotContain("document_json", body, StringComparison.Ordinal);
        Assert.DoesNotContain(alphaText, body, StringComparison.Ordinal);
        Assert.DoesNotContain(bravoText, body, StringComparison.Ordinal);
        Assert.DoesNotContain(newerText, body, StringComparison.Ordinal);
        Assert.DoesNotContain(otherText, body, StringComparison.Ordinal);
        Assert.DoesNotContain("Other desk title", body, StringComparison.Ordinal);
        Assert.DoesNotContain(otherId, body, StringComparison.Ordinal);
        Assert.Contains(olderA, body, StringComparison.Ordinal);
        Assert.Contains(olderB, body, StringComparison.Ordinal);
        Assert.Contains(newer, body, StringComparison.Ordinal);
        Assert.DoesNotContain("Alpha title", body, StringComparison.Ordinal);
        Assert.DoesNotContain("Bravo title", body, StringComparison.Ordinal);
        Assert.DoesNotContain("Newer title", body, StringComparison.Ordinal);
        Assert.Contains(newerSheet.Envelope, body, StringComparison.Ordinal);

        using var parsed = JsonDocument.Parse(body);
        var rows = parsed.RootElement.GetProperty("drafts");
        Assert.Equal(3, rows.GetArrayLength());
        Assert.Equal(newer, rows[0].GetProperty("id").GetString());
        Assert.Equal(newerText, TestVault.OpenDraft(rows[0].GetProperty("envelope").GetRawText(), newerSheet.Owner).Contains(newerText, StringComparison.Ordinal) ? newerText : "");
        var olderIds = new[] { olderA, olderB }.OrderBy(id => id, StringComparer.Ordinal).ToArray();
        var envelopes = new Dictionary<string, TestVault.Protected>
        {
            [olderA] = alpha,
            [olderB] = bravo,
        };
        Assert.Equal(olderIds[0], rows[1].GetProperty("id").GetString());
        Assert.Equal(envelopes[olderIds[0]].Envelope, rows[1].GetProperty("envelope").GetRawText());
        Assert.Equal(olderIds[1], rows[2].GetProperty("id").GetString());
        Assert.Equal(envelopes[olderIds[1]].Envelope, rows[2].GetProperty("envelope").GetRawText());
        foreach (var row in rows.EnumerateArray())
        {
            var names = row.EnumerateObject().Select(property => property.Name).ToArray();
            Assert.Equal(["id", "envelope"], names);
            Assert.False(row.TryGetProperty("title", out _));
            Assert.False(row.TryGetProperty("document", out _));
            Assert.False(row.TryGetProperty("document_json", out _));
        }

        using var otherList = await GetDraftList(otherClient, otherCookie);
        var otherBody = await otherList.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, otherList.StatusCode);
        Assert.Contains(otherId, otherBody, StringComparison.Ordinal);
        Assert.Contains(otherSheet.Envelope, otherBody, StringComparison.Ordinal);
        Assert.DoesNotContain("Other desk title", otherBody, StringComparison.Ordinal);
        Assert.DoesNotContain(newer, otherBody, StringComparison.Ordinal);
        Assert.DoesNotContain("Newer title", otherBody, StringComparison.Ordinal);
        Assert.DoesNotContain("Alpha title", otherBody, StringComparison.Ordinal);
        Assert.DoesNotContain(alphaText, otherBody, StringComparison.Ordinal);

        var sawTemplate = false;
        foreach (var line in _factory.Capture.Lines)
        {
            Assert.DoesNotContain(cookie, line, StringComparison.Ordinal);
            Assert.DoesNotContain(otherCookie, line, StringComparison.Ordinal);
            Assert.DoesNotContain("Newer title", line, StringComparison.Ordinal);
            Assert.DoesNotContain("Other desk title", line, StringComparison.Ordinal);
            Assert.DoesNotContain(alphaText, line, StringComparison.Ordinal);
            if (line == "GET /drafts")
            {
                sawTemplate = true;
            }
        }

        Assert.True(sawTemplate);
        AssertSecurityHeaders(listed);
    }

    [Fact]
    public Task Elegant_and_medieval_canonicalize_with_face_between_blocks_and_page_count()
    {
        const string elegant = """{"blocks":[],"face":"elegant","pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"Notes","version":1}""";
        const string elegantInput = """{"title":"Notes","version":1,"thicknessMm":0.1,"runningHead":"","pageCount":8,"face":"elegant","blocks":[]}""";
        Assert.True(DocumentJson.TryCanonicalize(elegantInput, out var elegantCanonical, out var elegantTitle));
        Assert.Equal("Notes", elegantTitle);
        Assert.Equal(elegant, elegantCanonical);
        var faceAt = elegant.IndexOf("\"face\"", StringComparison.Ordinal);
        var blocksAt = elegant.IndexOf("\"blocks\"", StringComparison.Ordinal);
        var pagesAt = elegant.IndexOf("\"pageCount\"", StringComparison.Ordinal);
        Assert.True(blocksAt < faceAt && faceAt < pagesAt);

        const string medieval = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Ink"}],"face":"medieval","pageCount":8,"runningHead":"Head","thicknessMm":0.2,"title":"Book","version":1}""";
        const string medievalInput = """
            {"runningHead":"Head","title":"Book","face":"medieval","version":1,"pageCount":8,"thicknessMm":0.2,"blocks":[{"text":"Ink","page":1,"kind":"paragraph","id":"blk_0123456789ab"}]}
            """;
        Assert.True(DocumentJson.TryCanonicalize(medievalInput, out var medievalCanonical, out var medievalTitle));
        Assert.Equal("Book", medievalTitle);
        Assert.Equal(medieval, medievalCanonical);
        var medievalFace = medieval.IndexOf("\"face\"", StringComparison.Ordinal);
        var medievalBlocks = medieval.IndexOf("\"blocks\"", StringComparison.Ordinal);
        var medievalPages = medieval.IndexOf("\"pageCount\"", StringComparison.Ordinal);
        Assert.True(medievalBlocks < medievalFace && medievalFace < medievalPages);
        return Task.CompletedTask;
    }

    [Fact]
    public Task A_document_without_face_keeps_the_old_canonical_string()
    {
        const string old = """{"blocks":[{"id":"blk_0123456789ab","kind":"paragraph","page":1,"text":"Ink"}],"pageCount":8,"runningHead":"Head","thicknessMm":0.2,"title":"Book","version":1}""";
        Assert.True(DocumentJson.TryCanonicalize(old, out var canonical, out var title));
        Assert.Equal("Book", title);
        Assert.Equal(old, canonical);
        Assert.DoesNotContain("face", canonical, StringComparison.Ordinal);
        Assert.Equal(DocumentJson.Empty, DraftStore.EmptyDocument);
        return Task.CompletedTask;
    }

    [Fact]
    public async Task Typed_empty_and_script_faces_are_rejected_and_write_nothing()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        string[] cases =
        [
            """{"blocks":[],"face":"typed","pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[],"face":"","pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[],"face":"script","pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
            """{"blocks":[],"extra":true,"face":"elegant","pageCount":8,"runningHead":"","thicknessMm":0.1,"title":"","version":1}""",
        ];

        foreach (var json in cases)
        {
            await AssertRejected(client, id, cookie, json);
        }
    }

    [Fact]
    public async Task Delete_without_a_cookie_is_not_found_and_creates_nothing()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var before = CountDrafts(DatabasePath);

        using var absentRequest = new HttpRequestMessage(HttpMethod.Delete, "/drafts/" + id);
        absentRequest.Headers.Add("X-Quoin-Request", "1");
        var absent = await client.SendAsync(absentRequest);
        var absentBody = await absent.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.NotFound, absent.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", absentBody);
        Assert.False(absent.Headers.Contains("Set-Cookie"));
        AssertSecurityHeaders(absent);

        using var malformed = new HttpRequestMessage(HttpMethod.Delete, "/drafts/" + id);
        malformed.Headers.Add("X-Quoin-Request", "1");
        malformed.Headers.Add("Cookie", DeskKey.CookieName + "=not-a-key");
        var rejected = await client.SendAsync(malformed);
        Assert.Equal(HttpStatusCode.NotFound, rejected.StatusCode);
        Assert.Equal(absentBody, await rejected.Content.ReadAsStringAsync());
        Assert.False(rejected.Headers.Contains("Set-Cookie"));

        using var badId = await DeleteDraft(client, "not-an-id", cookie);
        Assert.Equal(HttpStatusCode.NotFound, badId.StatusCode);
        Assert.Equal(absentBody, await badId.Content.ReadAsStringAsync());
        Assert.False(badId.Headers.Contains("Set-Cookie"));

        using var noHeader = await DeleteDraft(client, id, cookie, requestHeader: false);
        Assert.Equal(HttpStatusCode.BadRequest, noHeader.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", await noHeader.Content.ReadAsStringAsync());
        Assert.False(noHeader.Headers.Contains("Set-Cookie"));

        Assert.Equal(before, CountDrafts(DatabasePath));
        using var still = await GetDraft(client, id, cookie);
        Assert.Equal(HttpStatusCode.OK, still.StatusCode);
    }

    [Fact]
    public async Task One_desk_cannot_delete_another_desks_draft()
    {
        using var owner = CreateClient();
        using var created = await PostDraft(owner);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        var before = CountDrafts(DatabasePath);

        using var other = CreateClient();
        using var otherDraft = await PostDraft(other);
        var otherCookie = RequireCookie(otherDraft);
        var otherId = await ReadId(otherDraft);

        using var wrong = await DeleteDraft(other, id, otherCookie);
        var wrongBody = await wrong.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.NotFound, wrong.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", wrongBody);
        Assert.False(wrong.Headers.Contains("Set-Cookie"));
        Assert.DoesNotContain(id, wrongBody, StringComparison.Ordinal);
        Assert.DoesNotContain(cookie, wrongBody, StringComparison.Ordinal);

        using var missing = await DeleteDraft(owner, new string('b', 32), cookie);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal(wrongBody, await missing.Content.ReadAsStringAsync());

        Assert.Equal(before + 1, CountDrafts(DatabasePath));
        using var still = await GetDraft(owner, id, cookie);
        Assert.Equal(HttpStatusCode.OK, still.StatusCode);
        using var otherStill = await GetDraft(other, otherId, otherCookie);
        Assert.Equal(HttpStatusCode.OK, otherStill.StatusCode);
    }

    [Fact]
    public async Task Owner_delete_removes_the_draft_row_and_leaves_the_sealed_proof()
    {
        using var client = CreateClient();
        using var created = await PostDraft(client);
        var cookie = RequireCookie(created);
        var id = await ReadId(created);
        const string sentinel = "quoin-delete-body-sentinel";
        const string title = "QuoinDeleteKept";
        var json = "{\"blocks\":[{\"id\":\"blk_0123456789ab\",\"kind\":\"paragraph\",\"page\":1,\"text\":\""
            + sentinel
            + "\"}],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\""
            + title
            + "\",\"version\":1}";
        var protectedDraft = TestVault.Protect(json);
        using var saved = await PutDraft(client, id, cookie, protectedDraft.Envelope);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var sample = TestVault.SealOf(json);

        using var sealRequest = new HttpRequestMessage(HttpMethod.Post, "/drafts/" + id + "/seal");
        sealRequest.Headers.Add("X-Quoin-Request", "1");
        sealRequest.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        sealRequest.Content = new StringContent(sample.RequestJson, Encoding.UTF8, "application/json");
        var sealedResponse = await client.SendAsync(sealRequest);
        var sealedBody = await sealedResponse.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, sealedResponse.StatusCode);
        using var sealedJson = JsonDocument.Parse(sealedBody);
        var token = sealedJson.RootElement.GetProperty("token").GetString();
        var editionId = sealedJson.RootElement.GetProperty("editionId").GetString();
        Assert.False(string.IsNullOrEmpty(token));
        Assert.False(string.IsNullOrEmpty(editionId));
        var editionsBefore = CountEditions(DatabasePath);

        var draftsBefore = CountDrafts(DatabasePath);
        using var deleted = await DeleteDraft(client, id, cookie);
        var deletedBody = await deleted.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        Assert.Equal("""{"deleted":true}""", deletedBody);
        Assert.False(deleted.Headers.Contains("Set-Cookie"));
        Assert.DoesNotContain(sentinel, deletedBody, StringComparison.Ordinal);
        Assert.DoesNotContain(title, deletedBody, StringComparison.Ordinal);
        Assert.DoesNotContain(cookie, deletedBody, StringComparison.Ordinal);
        Assert.Equal(draftsBefore - 1, CountDrafts(DatabasePath));
        Assert.Equal(editionsBefore, CountEditions(DatabasePath));
        Assert.Null(EditionDraftId(DatabasePath, editionId!));

        using var gone = await GetDraft(client, id, cookie);
        Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
        Assert.Equal("""{"error":"not_found"}""", await gone.Content.ReadAsStringAsync());

        using var proof = await client.GetAsync("/p/" + token);
        var proofBody = await proof.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, proof.StatusCode);
        Assert.DoesNotContain(sentinel, proofBody, StringComparison.Ordinal);
        Assert.DoesNotContain(title, proofBody, StringComparison.Ordinal);
        Assert.Equal(json, TestVault.OpenLink(JsonDocument.Parse(proofBody).RootElement.GetProperty("document").GetRawText(), sample.LinkKey));
        AssertTextAbsent(DatabasePath, sentinel);
        AssertTextAbsent(DatabasePath, title);

        var sawTemplate = false;
        foreach (var line in _factory.Capture.Lines)
        {
            Assert.DoesNotContain(cookie, line, StringComparison.Ordinal);
            Assert.DoesNotContain(token, line, StringComparison.Ordinal);
            Assert.DoesNotContain(sentinel, line, StringComparison.Ordinal);
            Assert.DoesNotContain(title, line, StringComparison.Ordinal);
            if (line == "DELETE /drafts/{id}")
            {
                sawTemplate = true;
            }
        }

        Assert.True(sawTemplate);
        AssertSecurityHeaders(deleted);
    }

    private string DatabasePath => _factory.Services.GetRequiredService<DraftStore>().DatabasePath;

    private async Task AssertRejected(HttpClient client, string id, string cookie, string json)
    {
        var before = ReadSnapshot(DatabasePath, id);
        using var response = await PutDraft(client, id, cookie, json);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("""{"error":"bad_request"}""", body);
        Assert.DoesNotContain("SELECT", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("sqlite", body, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(before, ReadSnapshot(DatabasePath, id));
    }

    private static async Task<HttpResponseMessage> PutDraft(
        HttpClient client,
        string id,
        string cookie,
        string json,
        bool requestHeader = true)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, "/drafts/" + id);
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

    private static async Task<HttpResponseMessage> DeleteDraft(
        HttpClient client,
        string id,
        string? cookie,
        bool requestHeader = true)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "/drafts/" + id);
        if (requestHeader)
        {
            request.Headers.Add("X-Quoin-Request", "1");
        }

        if (!string.IsNullOrEmpty(cookie))
        {
            request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        }

        return await client.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> GetDraft(HttpClient client, string id, string cookie)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/drafts/" + id);
        request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        return await client.SendAsync(request);
    }

    private static DraftSnapshot ReadSnapshot(string databasePath, string id)
    {
        using var connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = databasePath,
            Mode = SqliteOpenMode.ReadWrite,
            ForeignKeys = true
        }.ToString());
        connection.Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT title, document_json, updated_at
            FROM drafts
            WHERE id = $id;
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        using var reader = command.ExecuteReader();
        Assert.True(reader.Read());
        return new DraftSnapshot(reader.GetString(0), reader.GetString(1), reader.GetString(2));
    }

    private static int CountOf(string haystack, string needle)
    {
        var count = 0;
        var index = 0;
        while ((index = haystack.IndexOf(needle, index, StringComparison.Ordinal)) >= 0)
        {
            count++;
            index += needle.Length;
        }

        return count;
    }

    private sealed record DraftSnapshot(string Title, string Document, string UpdatedAt);

    private static async Task<HttpResponseMessage> PostDraft(HttpClient client, string? cookie = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/drafts");
        request.Headers.Add("X-Quoin-Request", "1");
        if (!string.IsNullOrEmpty(cookie))
        {
            request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        }

        request.Content = new StringContent(TestVault.OpaqueDraft(), Encoding.UTF8, "application/json");
        return await client.SendAsync(request);
    }

    private static async Task<HttpResponseMessage> GetDraftList(HttpClient client, string? cookie)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/drafts");
        if (!string.IsNullOrEmpty(cookie))
        {
            request.Headers.Add("Cookie", DeskKey.CookieName + "=" + cookie);
        }

        return await client.SendAsync(request);
    }

    private static string Sheet(string title, string text)
    {
        return "{\"blocks\":[{\"id\":\"blk_0123456789ab\",\"kind\":\"paragraph\",\"page\":1,\"text\":\""
            + text
            + "\"}],\"pageCount\":8,\"runningHead\":\"\",\"thicknessMm\":0.1,\"title\":\""
            + title
            + "\",\"version\":1}";
    }

    private static long CountDrafts(string databasePath)
    {
        using var connection = OpenDatabase(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT COUNT(*) FROM drafts;";
        return (long)command.ExecuteScalar()!;
    }

    private static long CountEditions(string databasePath)
    {
        using var connection = OpenDatabase(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT COUNT(*) FROM editions;";
        return (long)command.ExecuteScalar()!;
    }

    private static string? EditionDraftId(string databasePath, string editionId)
    {
        using var connection = OpenDatabase(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT draft_id FROM editions WHERE id = $id;";
        command.Parameters.Add("$id", SqliteType.Text).Value = editionId;
        var value = command.ExecuteScalar();
        Assert.NotNull(value);
        return value is DBNull ? null : (string)value!;
    }

    private static void SetCreatedAt(string databasePath, string id, string createdAt)
    {
        using var connection = OpenDatabase(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "UPDATE drafts SET created_at = $created WHERE id = $id;";
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        command.Parameters.Add("$created", SqliteType.Text).Value = createdAt;
        Assert.Equal(1, command.ExecuteNonQuery());
    }

    private static void SetUpdatedAt(string databasePath, string id, string updatedAt)
    {
        using var connection = OpenDatabase(databasePath);
        using var command = connection.CreateCommand();
        command.CommandText = "UPDATE drafts SET updated_at = $updated WHERE id = $id;";
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        command.Parameters.Add("$updated", SqliteType.Text).Value = updatedAt;
        Assert.Equal(1, command.ExecuteNonQuery());
    }

    private static SqliteConnection OpenDatabase(string databasePath)
    {
        var connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = databasePath,
            Mode = SqliteOpenMode.ReadWrite,
            ForeignKeys = true
        }.ToString());
        connection.Open();
        return connection;
    }

    private static string RequireCookie(HttpResponseMessage response)
    {
        var header = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        var parts = header.Split(';').Select(part => part.Trim()).ToArray();
        var pair = parts[0];
        const string prefix = "quoin_desk=";
        Assert.StartsWith(prefix, pair, StringComparison.Ordinal);
        var value = pair[prefix.Length..];
        Assert.True(DeskKey.LooksLikeKey(value));
        Assert.Contains(parts, part => part.Equals("httponly", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(parts, part => part.Equals("samesite=lax", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(parts, part => part.Equals("path=/", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(parts, part => part.Equals("secure", StringComparison.OrdinalIgnoreCase));

        var maxAge = Regex.Match(header, @"max-age=(\d+)", RegexOptions.IgnoreCase);
        Assert.True(maxAge.Success);
        Assert.Equal(400L * 24 * 60 * 60, long.Parse(maxAge.Groups[1].Value));
        return value;
    }

    private static async Task<string> ReadId(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        var id = Regex.Match(body, """"id":"([0-9a-f]{32})"""").Groups[1].Value;
        Assert.Equal(32, id.Length);
        Assert.DoesNotContain("title", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("owner", body, StringComparison.OrdinalIgnoreCase);
        return id;
    }

    private static void AssertHashes(string databasePath, string cookie, string firstId, string secondId)
    {
        using var connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = databasePath,
            Mode = SqliteOpenMode.ReadWrite,
            ForeignKeys = true
        }.ToString());
        connection.Open();

        using (var pragma = connection.CreateCommand())
        {
            pragma.CommandText = "PRAGMA foreign_keys;";
            Assert.Equal(1L, Convert.ToInt64(pragma.ExecuteScalar()));
        }

        using (var journal = connection.CreateCommand())
        {
            journal.CommandText = "PRAGMA journal_mode;";
            Assert.Equal("wal", journal.ExecuteScalar()!.ToString());
        }

        using var columns = connection.CreateCommand();
        columns.CommandText = "SELECT name FROM pragma_table_info('drafts') ORDER BY cid;";
        using var columnReader = columns.ExecuteReader();
        var names = new List<string>();
        while (columnReader.Read())
        {
            names.Add(columnReader.GetString(0));
        }

        Assert.Equal(
            ["id", "owner_key_hash", "title", "document_json", "created_at", "updated_at"],
            names);

        using var rows = connection.CreateCommand();
        rows.CommandText = """
            SELECT id, owner_key_hash, title, document_json, created_at, updated_at
            FROM drafts
            WHERE id IN ($first, $second);
            """;
        rows.Parameters.Add("$first", SqliteType.Text).Value = firstId;
        rows.Parameters.Add("$second", SqliteType.Text).Value = secondId;
        using var reader = rows.ExecuteReader();
        var count = 0;
        while (reader.Read())
        {
            count++;
            var hash = reader.GetString(1);
            Assert.Equal(64, hash.Length);
            Assert.Matches("^[0-9a-f]{64}$", hash);
            Assert.NotEqual(cookie, hash);
            Assert.Equal(DeskKey.Hash(cookie), hash);
            Assert.Equal("", reader.GetString(2));
            Assert.True(CipherEnvelope.TryDraft(reader.GetString(3), out _));
            Assert.DoesNotContain("\"blocks\"", reader.GetString(3), StringComparison.Ordinal);
            for (var i = 0; i < reader.FieldCount; i++)
            {
                Assert.DoesNotContain(cookie, reader.GetString(i), StringComparison.Ordinal);
            }
        }

        Assert.Equal(2, count);
    }

    private static void AssertTextAbsent(string databasePath, string text)
    {
        var directory = Path.GetDirectoryName(databasePath)!;
        var utf8 = Encoding.UTF8.GetBytes(text);
        var utf16 = Encoding.Unicode.GetBytes(text);
        foreach (var file in Directory.GetFiles(directory))
        {
            var bytes = ReadShared(file);
            Assert.True(IndexOf(bytes, utf8) < 0, text);
            Assert.True(IndexOf(bytes, utf16) < 0, text);
        }
    }

    private static void AssertCookieAbsentFromFiles(string databasePath, string cookie)
    {
        var directory = Path.GetDirectoryName(databasePath)!;
        var cookieUtf8 = Encoding.UTF8.GetBytes(cookie);
        var cookieUtf16 = Encoding.Unicode.GetBytes(cookie);
        foreach (var file in Directory.GetFiles(directory))
        {
            var bytes = ReadShared(file);
            Assert.True(IndexOf(bytes, cookieUtf8) < 0);
            Assert.True(IndexOf(bytes, cookieUtf16) < 0);
        }
    }

    private static void AssertSecurityHeaders(HttpResponseMessage response)
    {
        Assert.Equal(
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
            SingleHeader(response, "Content-Security-Policy"));
        Assert.Equal("nosniff", SingleHeader(response, "X-Content-Type-Options"));
        Assert.Equal("no-referrer", SingleHeader(response, "Referrer-Policy"));
        Assert.Equal("camera=(), microphone=(), geolocation=()", SingleHeader(response, "Permissions-Policy"));
        Assert.Equal("same-origin", SingleHeader(response, "Cross-Origin-Opener-Policy"));
        Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"));
    }

    private static string SingleHeader(HttpResponseMessage response, string name)
    {
        return Assert.Single(response.Headers.GetValues(name));
    }

    private HttpClient CreateClient()
    {
        return _factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            HandleCookies = false
        });
    }

    private static byte[] ReadShared(string file)
    {
        using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using var memory = new MemoryStream();
        stream.CopyTo(memory);
        return memory.ToArray();
    }

    private static int IndexOf(byte[] haystack, byte[] needle)
    {
        if (needle.Length == 0 || haystack.Length < needle.Length)
        {
            return -1;
        }

        for (var i = 0; i <= haystack.Length - needle.Length; i++)
        {
            var match = true;
            for (var j = 0; j < needle.Length; j++)
            {
                if (haystack[i + j] != needle[j])
                {
                    match = false;
                    break;
                }
            }

            if (match)
            {
                return i;
            }
        }

        return -1;
    }
}
