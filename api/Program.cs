using System.Text;
using System.Text.Json;
using Quoin;

var builder = WebApplication.CreateBuilder(args);

// Route templates only. Framework request logs include the raw path.
builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);

// One SQLite file for every store. A blank Quoin:DatabasePath uses data/quoin.sqlite under the content root.
builder.Services.AddSingleton(sp =>
{
    var configuration = sp.GetRequiredService<IConfiguration>();
    var environment = sp.GetRequiredService<IWebHostEnvironment>();
    var configured = configuration["Quoin:DatabasePath"];
    var path = string.IsNullOrWhiteSpace(configured)
        ? Path.Combine(environment.ContentRootPath, "data", "quoin.sqlite")
        : Path.GetFullPath(configured);
    return new DraftStore(path);
});

builder.Services.AddSingleton(sp =>
{
    var drafts = sp.GetRequiredService<DraftStore>();
    return new EditionStore(drafts.DatabasePath);
});

builder.Services.AddSingleton(sp =>
{
    var drafts = sp.GetRequiredService<DraftStore>();
    return new CredentialStore(drafts.DatabasePath);
});

builder.Services.AddSingleton(sp =>
{
    var drafts = sp.GetRequiredService<DraftStore>();
    return new IdentityStore(drafts.DatabasePath);
});

builder.Services.AddSingleton(sp =>
{
    var drafts = sp.GetRequiredService<DraftStore>();
    var identities = sp.GetRequiredService<IdentityStore>();
    return new MailStore(drafts.DatabasePath, identities);
});

builder.Services.AddSingleton<CeremonyCache>();
builder.Services.AddSingleton<PasskeyCeremony>();
builder.Services.AddSingleton<RateWindow>();

var app = builder.Build();
// Resolve the stores now so a bad database path fails at startup, before the first request.
app.Services.GetRequiredService<DraftStore>();
app.Services.GetRequiredService<EditionStore>();
app.Services.GetRequiredService<CredentialStore>();
app.Services.GetRequiredService<IdentityStore>();
app.Services.GetRequiredService<MailStore>();
if (TestFriend.Enabled(app.Configuration))
{
    TestFriend.Ensure(app.Services.GetRequiredService<IdentityStore>());
}

// Write the cabin security headers on this response, then again when the response starts.
// context is the current request and next runs the rest of the pipeline. Returns the pipeline task.
// Side effects: rewrites the response headers through SecurityHeaders.Apply, including dropping a cross-origin allow header.
app.Use(async (context, next) =>
{
    SecurityHeaders.Apply(context.Response);
    // Apply again when the response starts, so a later writer cannot leave a looser header.
    context.Response.OnStarting(() =>
    {
        SecurityHeaders.Apply(context.Response);
        return Task.CompletedTask;
    });
    await next();
});

// Catch an unhandled exception, log it, and answer with one generic JSON body.
// errorApp is the nested pipeline that runs after a throw. Returns nothing.
// Side effects: logs the exception and writes status 500 with {"error":"server_error"}. The exception text stays in the log.
app.UseExceptionHandler(errorApp =>
{
    errorApp.Run(async context =>
    {
        var feature = context.Features.Get<Microsoft.AspNetCore.Diagnostics.IExceptionHandlerPathFeature>();
        if (feature?.Error is not null)
        {
            app.Logger.LogError(feature.Error, "Unhandled exception at {Path}", feature.Path);
        }

        // The client sees one generic body. The exception text stays in the log.
        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        context.Response.ContentType = "application/json; charset=utf-8";
        await context.Response.WriteAsync("""{"error":"server_error"}""");
    });
});

// Liveness check. The body is plain text so a probe does not have to parse JSON.
app.MapGet("/health", () => Results.Text("ok", "text/plain"));

// Save a draft envelope for this desk. No cookie issues one; a cookie that is not a desk key is refused, and the body has to be a draft cipher.
// Requires X-Quoin-Request. Returns the new draft id. The raw cookie is set only when this request issued it; rows store the hash.
app.MapPost("/drafts", async (HttpContext context, DraftStore store) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    var posted = await ReadBody(context.Request, CipherEnvelope.MaxBytes);
    if (posted is null || !CipherEnvelope.TryDraft(posted, out var envelope))
    {
        return BadRequestBody();
    }

    string ownerKey;
    var issued = false;
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing) || string.IsNullOrEmpty(existing))
    {
        ownerKey = DeskKey.Create();
        issued = true;
    }
    else if (!DeskKey.LooksLikeKey(existing))
    {
        return BadRequestBody();
    }
    else
    {
        ownerKey = existing;
    }

    var draft = store.Insert(DeskKey.Hash(ownerKey), envelope);
    if (issued)
    {
        context.Response.Cookies.Append(DeskKey.CookieName, ownerKey, DeskKey.CookieOptions(context.Request));
    }

    return JsonBody(DraftCreated(draft.Id));
});

// The shelf for this desk. Asking without a usable cookie does not create one.
// Returns ids and envelopes for that desk. A missing or garbage cookie is the same 404 as a missing draft.
app.MapGet("/drafts", (HttpContext context, DraftStore store) =>
{
    // Route template only. A missing cookie is the same 404 as a missing draft, and it does not issue one.
    LogRoute(app.Logger, "GET /drafts");
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing))
    {
        return NotFoundBody();
    }

    return JsonBody(DraftList(store.List(DeskKey.Hash(existing))));
});

// Read one draft. The id has to be 32 lowercase hex characters, and a wrong desk gets the same body as a missing id.
app.MapGet("/drafts/{id}", (string id, HttpContext context, DraftStore store) =>
{
    // Unknown id and the wrong desk share one body. No existence oracle.
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing)
        || !IsHexId(id))
    {
        return NotFoundBody();
    }

    var draft = store.Find(id, DeskKey.Hash(existing));
    if (draft is null)
    {
        return NotFoundBody();
    }

    return DraftBody(draft);
});

// Replace a draft envelope. The desk is confirmed before the body is read, and a wrong desk shares the 404.
// Requires X-Quoin-Request. The stored envelope is the canonical cipher form.
app.MapPut("/drafts/{id}", async (string id, HttpContext context, DraftStore store) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    // Unknown id and the wrong desk share one body. The document is not read until the desk matches.
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing)
        || !IsHexId(id))
    {
        return NotFoundBody();
    }

    var owner = DeskKey.Hash(existing);
    if (store.Find(id, owner) is null)
    {
        return NotFoundBody();
    }

    var body = await ReadBody(context.Request, CipherEnvelope.MaxBytes);
    if (body is null || !CipherEnvelope.TryDraft(body, out var envelope))
    {
        return BadRequestBody();
    }

    var draft = store.Update(id, owner, envelope);
    if (draft is null)
    {
        return NotFoundBody();
    }

    return DraftBody(draft);
});

// Delete a draft this desk owns. The id is checked as hex first, and a miss does not reveal whether some other desk has that id.
// Requires X-Quoin-Request. A sealed edition that pointed at the draft keeps its snapshot.
app.MapDelete("/drafts/{id}", (string id, HttpContext context, DraftStore store) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    // Route template only. A missing cookie matches a missing draft and does not issue one.
    LogRoute(app.Logger, "DELETE /drafts/{id}");
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing)
        || !IsHexId(id))
    {
        return NotFoundBody();
    }

    if (!store.Delete(id, DeskKey.Hash(existing)))
    {
        return NotFoundBody();
    }

    return JsonBody("""{"deleted":true}""");
});

// Seal a draft into a timed proof link. The page count has to be 4, 8, or 16, and sealing is rate limited per desk.
// Requires X-Quoin-Request. Returns the edition id, proof id, content hash, expiry, and the raw token once. The proof row stores only the token hash.
app.MapPost("/drafts/{id}/seal", async (string id, HttpContext context, DraftStore drafts, EditionStore editions, RateWindow rates) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "POST /drafts/{id}/seal");

    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing)
        || !IsHexId(id))
    {
        return NotFoundBody();
    }

    var owner = DeskKey.Hash(existing);
    var draft = drafts.Find(id, owner);
    if (draft is null)
    {
        return NotFoundBody();
    }

    var posted = await ReadBody(context.Request, CipherEnvelope.MaxBytes);
    if (posted is null || !SealRequests.TryParse(posted, out var request) || !Imposition.EveryPageOnce(request.PageCount))
    {
        return BadRequestBody();
    }

    // Count the seal after the body is accepted, so a bad body does not spend the window.
    if (!rates.TryConsume("seal:" + LimitKey(context), RateWindow.SealLimit))
    {
        return TooManyBody();
    }

    var link = editions.Insert(
        id,
        owner,
        request.Envelope,
        request.ContentHash,
        request.LinkWrap,
        request.PageCount,
        request.ThicknessMm,
        request.Days);
    return JsonBody(ProofJson.Seal(link));
});

// Open a live proof by its token. The token is hashed before lookup and is not passed to the logger.
// Missing, expired, and revoked tokens share the same 404. Returns the hash, seal time, frozen envelope, and marks.
app.MapGet("/p/{token}", (string token, EditionStore editions) =>
{
    // Route template only. The token is not a log argument.
    LogRoute(app.Logger, "GET /p/{token}");
    var live = LiveProof(editions, token);
    if (live is null)
    {
        return NotFoundBody();
    }

    return JsonBody(ProofJson.Proof(live));
});

// Add a mark to a live proof. The body is read first so a later refusal does not arrive while the upload is still coming in, and marking is rate limited.
// Requires X-Quoin-Request. The stored body is the canonical mark envelope. Returns the new mark.
app.MapPost("/p/{token}/marks", async (string token, HttpContext context, EditionStore editions, RateWindow rates) =>
{
    // Read the body before any other result. A response sent while the body is still
    // arriving makes the dev proxy report read ECONNRESET and drop the comment.
    var posted = await ReadBody(context.Request, 8192);
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "POST /p/{token}/marks");
    var live = LiveProof(editions, token);
    if (live is null)
    {
        return NotFoundBody();
    }

    if (!rates.TryConsume("mark:" + LimitKey(context), RateWindow.MarkLimit))
    {
        return TooManyBody();
    }

    if (posted is null || !CipherEnvelope.TryMark(posted, out var envelope))
    {
        return BadRequestBody();
    }

    var mark = editions.AddMark(DeskKey.Hash(token), envelope);
    if (mark is null)
    {
        return NotFoundBody();
    }

    return JsonBody(ProofJson.Mark(mark));
});

// Marks on an edition this desk owns, with the link wrap the owner needs to read them. Someone else's edition id is a 404.
// A missing wrap is JSON null. The desk cookie is required; a wrong desk looks the same as a missing edition.
app.MapGet("/editions/{id}/marks", (string id, HttpContext context, EditionStore editions) =>
{
    LogRoute(app.Logger, "GET /editions/{id}/marks");
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing)
        || !IsHexId(id))
    {
        return NotFoundBody();
    }

    var marks = editions.MarksForOwner(id, DeskKey.Hash(existing));
    if (marks is null)
    {
        return NotFoundBody();
    }

    return JsonBody(ProofJson.Marks(marks));
});

// Report whether this desk has a passkey. No usable cookie is a 404.
// Returns attached true or false. Does not issue a cookie.
app.MapGet("/desk", (HttpContext context, CredentialStore credentials) =>
{
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing))
    {
        return NotFoundBody();
    }

    return Results.Json(new { attached = credentials.HasOwner(DeskKey.Hash(existing)) });
});

// Start passkey registration for this desk. A desk that already has a credential is refused.
// Requires X-Quoin-Request and a desk cookie. Returns the WebAuthn create options. The challenge is cached in memory, not in SQLite.
app.MapPost("/credentials/options", (HttpContext context, PasskeyCeremony passkeys) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "POST /credentials/options");
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing))
    {
        return NotFoundBody();
    }

    var options = passkeys.BeginAttach(DeskKey.Hash(existing));
    if (options is null)
    {
        return BadRequestBody();
    }

    return JsonBody(options);
});

// Finish passkey registration and store the credential on this desk.
// Requires X-Quoin-Request and a desk cookie. A challenge issued for another desk is refused. Returns attached true.
app.MapPost("/credentials", async (HttpContext context, PasskeyCeremony passkeys) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "POST /credentials");
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing))
    {
        return NotFoundBody();
    }

    var posted = await ReadBody(context.Request, 16384);
    if (posted is null || !await passkeys.CompleteAttach(DeskKey.Hash(existing), posted))
    {
        return BadRequestBody();
    }

    return JsonBody("""{"attached":true}""");
});

// Start a discoverable passkey sign-in. No desk cookie is required; the assertion will name the desk.
// Requires X-Quoin-Request. Returns the WebAuthn get options. The challenge is not tied to a desk.
app.MapPost("/sessions/options", (HttpContext context, PasskeyCeremony passkeys) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "POST /sessions/options");
    var options = passkeys.BeginSignIn();
    if (options is null)
    {
        return BadRequestBody();
    }

    return JsonBody(options);
});

// Finish sign-in. A good assertion rotates the desk and session cookies and returns that desk's drafts. Assertions are rate limited, and an unknown credential gets its own error.
// Requires X-Quoin-Request. The old desk cookie stops matching any row. Raw cookies are set on the response and only their hashes are stored.
app.MapPost("/sessions", async (HttpContext context, PasskeyCeremony passkeys, RateWindow rates) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "POST /sessions");
    if (!rates.TryConsume("assert:" + LimitKey(context), RateWindow.AssertionLimit))
    {
        return TooManyBody();
    }

    var posted = await ReadBody(context.Request, 16384);
    if (posted is null)
    {
        return BadRequestBody();
    }

    var signIn = await passkeys.CompleteSignIn(posted);
    if (signIn.Rotation is null)
    {
        return signIn.Error == "unknown_credential"
            ? StatusJson("""{"error":"unknown_credential"}""", StatusCodes.Status400BadRequest)
            : BadRequestBody();
    }

    var rotation = signIn.Rotation;

    // Issue the new secrets. The previous cookies no longer open this library.
    context.Response.Cookies.Append(DeskKey.CookieName, rotation.OwnerKey, DeskKey.CookieOptions(context.Request));
    context.Response.Cookies.Append(
        CredentialStore.SessionCookieName,
        rotation.SessionToken,
        CredentialStore.SessionCookieOptions(context.Request));
    return JsonBody(DraftList(rotation.Drafts));
});

// Expire the desk cookie and the session cookie. The stored desk is left in place for the next sign-in.
// Requires X-Quoin-Request. Passkey and drafts stay. Returns signedOut true.
app.MapPost("/sessions/sign-out", (HttpContext context) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "POST /sessions/sign-out");
    ExpireCookie(context, DeskKey.CookieName, DeskKey.CookieOptions(context.Request));
    ExpireCookie(context, CredentialStore.SessionCookieName, CredentialStore.SessionCookieOptions(context.Request));
    return JsonBody("""{"signedOut":true}""");
});

// Publish this desk's encryption and signing keys. A fresh flag, or no cookie, issues a new desk; keys that differ from ones already stored conflict.
// Requires X-Quoin-Request. Keys must be 91-byte P-256 SPKI and must differ from each other. Returns the dashed public id and both keys.
app.MapPut("/identity", async (HttpContext context, IdentityStore identities) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "PUT /identity");
    var posted = await ReadBody(context.Request, 8192);
    if (posted is null || !TryIdentityKeys(posted, out var enc, out var sign, out var fresh))
    {
        return BadRequestBody();
    }

    string ownerKey;
    var issued = false;
    if (fresh || !context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing) || string.IsNullOrEmpty(existing))
    {
        ownerKey = DeskKey.Create();
        issued = true;
    }
    else if (!DeskKey.LooksLikeKey(existing))
    {
        return BadRequestBody();
    }
    else
    {
        ownerKey = existing;
    }

    var result = identities.Put(DeskKey.Hash(ownerKey), enc, sign);
    if (result == IdentityWrite.Invalid)
    {
        return BadRequestBody();
    }

    if (result == IdentityWrite.Conflict)
    {
        return StatusJson("""{"error":"key_exists"}""", StatusCodes.Status409Conflict);
    }

    if (issued)
    {
        context.Response.Cookies.Append(DeskKey.CookieName, ownerKey, DeskKey.CookieOptions(context.Request));
    }

    var identity = identities.FindByOwner(DeskKey.Hash(ownerKey));
    if (identity is null)
    {
        return NotFoundBody();
    }

    return JsonBody(IdentityBody(identity));
});

// Replace this desk's keys. The old public id is kept as an alias and letters that used it are moved to the new id.
// Requires X-Quoin-Request and a desk cookie. Returns the new identity. A missing desk is a 404.
app.MapPost("/identity/replace", async (HttpContext context, IdentityStore identities) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "POST /identity/replace");
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing))
    {
        return NotFoundBody();
    }

    var posted = await ReadBody(context.Request, 8192);
    if (posted is null || !TryIdentityKeys(posted, out var enc, out var sign, out _))
    {
        return BadRequestBody();
    }

    var result = identities.Replace(DeskKey.Hash(existing), enc, sign);
    if (result == IdentityWrite.Invalid)
    {
        return BadRequestBody();
    }

    if (result == IdentityWrite.Conflict)
    {
        return StatusJson("""{"error":"key_exists"}""", StatusCodes.Status409Conflict);
    }

    var replaced = identities.FindByOwner(DeskKey.Hash(existing));
    return replaced is null ? NotFoundBody() : JsonBody(IdentityBody(replaced));
});

// This desk's public keys. A missing cookie and a desk with no identity are both a 404.
// Returns the dashed public id and both public keys.
app.MapGet("/identity", (HttpContext context, IdentityStore identities) =>
{
    LogRoute(app.Logger, "GET /identity");
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing))
    {
        return NotFoundBody();
    }

    var identity = identities.FindByOwner(DeskKey.Hash(existing));
    if (identity is null)
    {
        return NotFoundBody();
    }

    return JsonBody(IdentityBody(identity));
});

// Hand out the test friend's public id, and only when that shortcut is enabled. The identity row is created on first use.
// When the shortcut is off, the route is a 404, the same as an unknown path.
app.MapGet("/test-friend", (IConfiguration configuration, IdentityStore identities) =>
{
    if (!TestFriend.Enabled(configuration))
    {
        return NotFoundBody();
    }

    TestFriend.Ensure(identities);
    return TestFriend.Ready ? JsonBody(TestFriend.Body()) : NotFoundBody();
});

// Public keys for an id, so a desk can write to someone whose cookie it does not have.
// An alias from a key rotation resolves to the current identity. An unknown id is a 404.
app.MapGet("/keys/{publicId}", (string publicId, IdentityStore identities) =>
{
    LogRoute(app.Logger, "GET /keys/{publicId}");
    var identity = identities.FindByPublicId(publicId);
    if (identity is null)
    {
        return NotFoundBody();
    }

    return JsonBody(IdentityBody(identity));
});

// Store this desk's friend-list ciphertext. The bytes are kept and the names are not read.
// Requires X-Quoin-Request, a desk cookie, and an identity. Returns saved true.
app.MapPut("/friends", async (HttpContext context, IdentityStore identities, MailStore mail) =>
{
    if (!TryOwner(context, identities, out var ownerHash))
    {
        return NotFoundBody();
    }

    var bytes = await ReadCipherBlob(context);
    if (bytes is null)
    {
        return BadRequestBody();
    }

    mail.PutBlob("friends", ownerHash, bytes);
    return JsonBody("""{"saved":true}""");
});

// Read this desk's friend list. The caller needs the request header, a desk cookie, and an identity.
// Returns the stored ciphertext as base64url. No row is a 404.
app.MapGet("/friends", (HttpContext context, IdentityStore identities, MailStore mail) =>
{
    if (!TryOwner(context, identities, out var ownerHash))
    {
        return NotFoundBody();
    }

    var bytes = mail.GetBlob("friends", ownerHash);
    return bytes is null ? NotFoundBody() : JsonBody(BlobBody(bytes));
});

// Store this desk's wrapped key backup.
// Requires X-Quoin-Request, a desk cookie, and an identity. The server stores the bytes and does not open them.
app.MapPut("/identity/backup", async (HttpContext context, IdentityStore identities, MailStore mail) =>
{
    if (!TryOwner(context, identities, out var ownerHash))
    {
        return NotFoundBody();
    }

    var bytes = await ReadCipherBlob(context);
    if (bytes is null)
    {
        return BadRequestBody();
    }

    mail.PutBlob("backup", ownerHash, bytes);
    return JsonBody("""{"saved":true}""");
});

// Read this desk's wrapped key backup back.
// Same gate as the friend list. No row is a 404.
app.MapGet("/identity/backup", (HttpContext context, IdentityStore identities, MailStore mail) =>
{
    if (!TryOwner(context, identities, out var ownerHash))
    {
        return NotFoundBody();
    }

    var bytes = mail.GetBlob("backup", ownerHash);
    return bytes is null ? NotFoundBody() : JsonBody(BlobBody(bytes));
});

// Send a letter from this desk to another public id. When the test friend is enabled and is the recipient, the letter is handed back to the sender.
// Requires X-Quoin-Request and an identity. The owner signs the permission and content hash. Returns the new letter id.
app.MapPost("/letters", async (HttpContext context, IdentityStore identities, MailStore mail) =>
{
    if (!HasRequestHeader(context) || !TryCaller(context, identities, out var caller))
    {
        return NotFoundBody();
    }

    var posted = await ReadBody(context.Request, 220_000);
    if (posted is null || !TryLetterCreate(posted, out var to, out var mode, out var hash, out var signature, out var envelope))
    {
        return BadRequestBody();
    }

    var created = mail.CreateLetter(caller.PublicId, to, mode, hash, signature, envelope);
    if (created.Status != MailWrite.Ok || created.Id is null)
    {
        return BadRequestBody();
    }

    if (TestFriend.Enabled(app.Configuration) && TestFriend.IsMatch(to))
    {
        // The shortcut has no second traveler, so the letter comes straight back to the sender.
        mail.ReturnToOwner(created.Id);
    }

    var sb = new StringBuilder();
    sb.Append("{\"id\":");
    DocumentJson.AppendQuoted(sb, created.Id);
    sb.Append('}');
    return JsonBody(sb.ToString());
});

// Letters this identity owns or currently holds.
// A desk cookie and an identity are required. Returns the letter list with dashed public ids.
app.MapGet("/letters", (HttpContext context, IdentityStore identities, MailStore mail) =>
{
    if (!TryCaller(context, identities, out var caller))
    {
        return NotFoundBody();
    }

    return JsonBody(LetterList(mail.ForPublicId(caller.PublicId)));
});

// Update a letter while this desk holds it. Permission is enforced in the store, and anyone who is not allowed gets not_allowed.
// Requires X-Quoin-Request. A missing letter is a 404. A bad field is a 400.
app.MapPost("/letters/{id}", async (string id, HttpContext context, IdentityStore identities, MailStore mail) =>
{
    if (!HasRequestHeader(context) || !TryCaller(context, identities, out var caller) || !IsHexId(id))
    {
        return NotFoundBody();
    }

    var posted = await ReadBody(context.Request, 220_000);
    if (posted is null || !TryLetterUpdate(posted, out var holder, out var envelope, out var sections, out var hash, out var editorSignature, out var mode))
    {
        return BadRequestBody();
    }

    var result = mail.UpdateLetter(caller.PublicId, id, holder, envelope, sections, hash, editorSignature, mode);
    return result switch
    {
        MailWrite.Ok => JsonBody("""{"saved":true}"""),
        MailWrite.Forbidden => StatusJson("""{"error":"not_allowed"}""", StatusCodes.Status403Forbidden),
        MailWrite.Missing => NotFoundBody(),
        _ => BadRequestBody()
    };
});

// Mark a letter received by its current holder, which clears the in-flight flag.
// Requires X-Quoin-Request. Anyone who is not the holder gets not_allowed.
app.MapPost("/letters/{id}/receive", (string id, HttpContext context, IdentityStore identities, MailStore mail) =>
{
    if (!HasRequestHeader(context) || !TryCaller(context, identities, out var caller) || !IsHexId(id))
    {
        return NotFoundBody();
    }

    var result = mail.Receive(caller.PublicId, id);
    return result switch
    {
        MailWrite.Ok => JsonBody("""{"saved":true}"""),
        MailWrite.Forbidden => StatusJson("""{"error":"not_allowed"}""", StatusCodes.Status403Forbidden),
        _ => NotFoundBody()
    };
});

// Replace a letter's envelope and section ciphertexts. Only the owner is allowed to rekey.
// Requires X-Quoin-Request. Signatures, hashes, and the holder stay as they were.
app.MapPost("/letters/{id}/rekey", async (string id, HttpContext context, IdentityStore identities, MailStore mail) =>
{
    if (!HasRequestHeader(context) || !TryCaller(context, identities, out var caller) || !IsHexId(id))
    {
        return NotFoundBody();
    }

    var posted = await ReadBody(context.Request, 400_000);
    if (posted is null || !TryRekey(posted, out var envelope, out var ciphers))
    {
        return BadRequestBody();
    }

    var result = mail.Rekey(caller.PublicId, id, envelope, ciphers);
    return result switch
    {
        MailWrite.Ok => JsonBody("""{"saved":true}"""),
        MailWrite.Forbidden => StatusJson("""{"error":"not_allowed"}""", StatusCodes.Status403Forbidden),
        MailWrite.Missing => NotFoundBody(),
        _ => BadRequestBody()
    };
});

// Revoke a proof this desk owns. Revoking one that is already revoked still succeeds, and a wrong desk is a 404.
// Requires X-Quoin-Request. After revoke, the share token looks the same as an unknown token.
app.MapPost("/proofs/{id}/revoke", (string id, HttpContext context, EditionStore editions) =>
{
    if (!HasRequestHeader(context))
    {
        return BadRequestBody();
    }

    LogRoute(app.Logger, "POST /proofs/{id}/revoke");
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var existing)
        || string.IsNullOrEmpty(existing)
        || !DeskKey.LooksLikeKey(existing)
        || !IsHexId(id))
    {
        return NotFoundBody();
    }

    if (!editions.Revoke(id, DeskKey.Hash(existing)))
    {
        return NotFoundBody();
    }

    return JsonBody("""{"revoked":true}""");
});

app.Run();

/// <summary>
/// Clear a cookie by deleting it with the path, Secure, SameSite, and HttpOnly
/// flags it was set with, expired at the Unix epoch. Those flags have to match or the browser keeps the old cookie.
/// </summary>
/// <param name="context">The current request. The delete is written on its response.</param>
/// <param name="name">The cookie name to expire.</param>
/// <param name="options">The flags the cookie was issued with. Path, Secure, SameSite, and HttpOnly are copied.</param>
static void ExpireCookie(HttpContext context, string name, CookieOptions options)
{
    context.Response.Cookies.Delete(name, new CookieOptions
    {
        Path = options.Path,
        Secure = options.Secure,
        SameSite = options.SameSite,
        HttpOnly = options.HttpOnly,
        IsEssential = true,
        Expires = DateTimeOffset.UnixEpoch,
    });
}

/// <summary>
/// True when X-Quoin-Request equals 1. A cross-site request can send the cookie
/// without that header, so the routes that call this do not treat the cookie as enough.
/// </summary>
/// <param name="context">The current request.</param>
/// <returns>True only when the header is exactly 1.</returns>
static bool HasRequestHeader(HttpContext context)
{
    return context.Request.Headers["X-Quoin-Request"] == "1";
}

/// <summary>
/// True for exactly 32 lowercase hex characters, the shape of stored ids.
/// Anything else is rejected before a row is looked up.
/// </summary>
/// <param name="id">The route id.</param>
/// <returns>True when the id has the stored shape.</returns>
static bool IsHexId(string id)
{
    if (id.Length != 32)
    {
        return false;
    }

    foreach (var c in id)
    {
        var digit = c is >= '0' and <= '9';
        var hex = c is >= 'a' and <= 'f';
        if (!digit && !hex)
        {
            return false;
        }
    }

    return true;
}

/// <summary>
/// JSON object with a drafts array. Each envelope is appended raw because the row already holds JSON.
/// </summary>
/// <param name="rows">Drafts for one desk, in the order the store returned them.</param>
/// <returns>JSON with a drafts array of id and envelope.</returns>
static string DraftList(IReadOnlyList<DeskDraft> rows)
{
    var sb = new StringBuilder();
    sb.Append("{\"drafts\":[");
    for (var i = 0; i < rows.Count; i++)
    {
        if (i > 0)
        {
            sb.Append(',');
        }

        sb.Append("{\"id\":");
        DocumentJson.AppendQuoted(sb, rows[i].Id);
        sb.Append(",\"envelope\":");
        sb.Append(rows[i].Envelope);
        sb.Append('}');
    }

    sb.Append("]}");
    return sb.ToString();
}

/// <summary>
/// JSON object containing only the new draft id.
/// </summary>
/// <param name="id">The new draft id.</param>
/// <returns>JSON with that id.</returns>
static string DraftCreated(string id)
{
    var sb = new StringBuilder();
    sb.Append("{\"id\":");
    DocumentJson.AppendQuoted(sb, id);
    sb.Append('}');
    return sb.ToString();
}

/// <summary>
/// JSON for one identity: the dashed public id and the two public keys as
/// base64url. Throws when the stored id cannot be formatted.
/// </summary>
/// <param name="identity">A row that already passed the store's shape check.</param>
/// <returns>JSON with publicId, encPublicKey, and signPublicKey.</returns>
/// <exception cref="InvalidOperationException">Thrown when the stored id cannot be formatted. The store is supposed to hide such a row.</exception>
static string IdentityBody(PublicIdentity identity)
{
    if (!PublicId.TryFormat(identity.PublicId, out var publicId))
    {
        throw new InvalidOperationException("Identity public id is not formattable.");
    }

    var sb = new StringBuilder();
    sb.Append("{\"publicId\":");
    DocumentJson.AppendQuoted(sb, publicId);
    sb.Append(",\"encPublicKey\":");
    DocumentJson.AppendQuoted(sb, BytesCodec.Base64Url(identity.EncPublicKey));
    sb.Append(",\"signPublicKey\":");
    DocumentJson.AppendQuoted(sb, BytesCodec.Base64Url(identity.SignPublicKey));
    sb.Append('}');
    return sb.ToString();
}

/// <summary>
/// Parse encPublicKey, signPublicKey, and an optional fresh boolean. A key that
/// is not a string, any other property, a repeated name, or a key that does not
/// decode to 91 bytes fails the read instead of becoming a server error.
/// </summary>
/// <param name="json">The posted body.</param>
/// <param name="enc">The encryption SPKI on success.</param>
/// <param name="sign">The signing SPKI on success.</param>
/// <param name="fresh">True when the body asked for a new desk. False when the field is absent.</param>
/// <returns>True when both keys decode to 91 bytes and no extra field is present.</returns>
static bool TryIdentityKeys(string json, out byte[] enc, out byte[] sign, out bool fresh)
{
    enc = [];
    sign = [];
    fresh = false;
    try
    {
        using var document = JsonDocument.Parse(json, new JsonDocumentOptions
        {
            CommentHandling = JsonCommentHandling.Disallow,
            MaxDepth = 4
        });
        if (document.RootElement.ValueKind != JsonValueKind.Object)
        {
            return false;
        }

        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var property in document.RootElement.EnumerateObject())
        {
            if (!seen.Add(property.Name) || property.Name is not ("encPublicKey" or "signPublicKey" or "fresh"))
            {
                return false;
            }
        }

        if (!seen.Contains("encPublicKey") || !seen.Contains("signPublicKey"))
        {
            return false;
        }

        if (document.RootElement.TryGetProperty("fresh", out var freshElement))
        {
            if (freshElement.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
            {
                return false;
            }

            fresh = freshElement.GetBoolean();
        }

        if (!document.RootElement.TryGetProperty("encPublicKey", out var encElement)
            || encElement.ValueKind != JsonValueKind.String
            || !document.RootElement.TryGetProperty("signPublicKey", out var signElement)
            || signElement.ValueKind != JsonValueKind.String)
        {
            return false;
        }

        var encText = encElement.GetString() ?? "";
        var signText = signElement.GetString() ?? "";
        return BytesCodec.TryBase64Url(encText, 91, out enc) && BytesCodec.TryBase64Url(signText, 91, out sign);
    }
    catch (JsonException)
    {
        return false;
    }
}

/// <summary>
/// One draft as a JSON response. The stored document is already JSON, so it is spliced in rather than quoted.
/// </summary>
/// <param name="draft">The row to return.</param>
/// <returns>A 200 JSON body with id and envelope.</returns>
static IResult DraftBody(DraftRow draft)
{
    var sb = new StringBuilder();
    sb.Append("{\"id\":");
    DocumentJson.AppendQuoted(sb, draft.Id);
    sb.Append(",\"envelope\":");
    sb.Append(draft.DocumentJson);
    sb.Append('}');
    return Results.Text(sb.ToString(), "application/json; charset=utf-8");
}

/// <summary>
/// Read the body as UTF-8 up to maxBytes. A Content-Length over the cap but
/// at most 256 KiB is drained before the refusal, so the response is not written
/// over a body still arriving; a larger declared length is refused without reading.
/// </summary>
/// <param name="request">The incoming request.</param>
/// <param name="maxBytes">The most bytes this route will accept.</param>
/// <returns>The body text, or null when the body is missing, over the cap, or could not be read within the cap.</returns>
static async Task<string?> ReadBody(HttpRequest request, int maxBytes)
{
    if (request.ContentLength is long length && length > maxBytes)
    {
        if (length <= 256 * 1024)
        {
            // Drain a modest oversize body so the refusal is not written while bytes are still arriving.
            await request.Body.CopyToAsync(Stream.Null);
        }

        return null;
    }

    var buffer = new byte[maxBytes + 1];
    var total = 0;
    while (total < buffer.Length)
    {
        var n = await request.Body.ReadAsync(buffer.AsMemory(total, buffer.Length - total));
        if (n == 0)
        {
            break;
        }

        total += n;
    }

    if (total > maxBytes)
    {
        return null;
    }

    return Encoding.UTF8.GetString(buffer, 0, total);
}

/// <summary>
/// Look up a live edition by proof token. A token that is not desk-key shaped
/// is refused before the store is asked, and the store sees only the hash.
/// </summary>
/// <param name="editions">The edition store.</param>
/// <param name="token">The raw share token from the route. It is not logged.</param>
/// <returns>The live edition, or null when the token is the wrong shape or the proof is not live.</returns>
static LiveEdition? LiveProof(EditionStore editions, string token)
{
    if (!DeskKey.LooksLikeKey(token))
    {
        return null;
    }

    return editions.FindLive(DeskKey.Hash(token));
}

/// <summary>
/// Choose the rate-limit bucket. A valid desk cookie hashes to the desk;
/// otherwise the remote address is hashed, or an empty string when there is no address, so the raw address is not kept.
/// </summary>
/// <param name="context">The current request.</param>
/// <returns>A hash used as the rate-window key. The raw cookie and address are not returned.</returns>
static string LimitKey(HttpContext context)
{
    if (context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var cookie)
        && DeskKey.LooksLikeKey(cookie))
    {
        return DeskKey.Hash(cookie);
    }

    var address = context.Connection.RemoteIpAddress;
    return DeskKey.Hash(address is null ? "" : address.ToString());
}

/// <summary>
/// Write one information line whose text is the route template. Callers pass
/// the template, not the request path, so a token or id is not logged.
/// </summary>
/// <param name="logger">The app logger.</param>
/// <param name="template">The route template, such as GET /p/{token}.</param>
static void LogRoute(ILogger logger, string template)
{
    logger.Log<string>(
        LogLevel.Information,
        new EventId(1, template),
        template,
        null,
        static (state, _) => state);
}

/// <summary>
/// A 200 whose body is JSON text the caller already built.
/// </summary>
/// <param name="json">The JSON text.</param>
/// <returns>A 200 result with UTF-8 JSON.</returns>
static IResult JsonBody(string json)
{
    return Results.Text(json, "application/json; charset=utf-8");
}

/// <summary>
/// 400 with the bad_request error, when a header, cookie, or body fails its shape check.
/// </summary>
/// <returns>A 400 JSON result.</returns>
static IResult BadRequestBody()
{
    return StatusJson("""{"error":"bad_request"}""", StatusCodes.Status400BadRequest);
}

/// <summary>
/// 404 with the not_found error. Missing rows and desks that do not match share this body on purpose.
/// </summary>
/// <returns>A 404 JSON result.</returns>
static IResult NotFoundBody()
{
    return StatusJson("""{"error":"not_found"}""", StatusCodes.Status404NotFound);
}

/// <summary>
/// 429 with the too_many error, once a rate window refuses the hit.
/// </summary>
/// <returns>A 429 JSON result.</returns>
static IResult TooManyBody()
{
    return StatusJson("""{"error":"too_many"}""", StatusCodes.Status429TooManyRequests);
}

/// <summary>
/// JSON text with a status code other than the default 200.
/// </summary>
/// <param name="json">The JSON text.</param>
/// <param name="statusCode">The HTTP status to send.</param>
/// <returns>A result with that status and UTF-8 JSON.</returns>
static IResult StatusJson(string json, int statusCode)
{
    return Results.Text(json, "application/json; charset=utf-8", statusCode: statusCode);
}

/// <summary>
/// Resolve the desk hash when the request header, a real desk cookie, and an
/// identity row are all present. Friend lists and key backups use this gate.
/// </summary>
/// <param name="context">The current request.</param>
/// <param name="identities">The identity store.</param>
/// <param name="ownerHash">The desk hash on success, or an empty string on failure.</param>
/// <returns>True when the header, cookie, and identity are all present.</returns>
static bool TryOwner(HttpContext context, IdentityStore identities, out string ownerHash)
{
    ownerHash = "";
    if (!HasRequestHeader(context)
        || !context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var key)
        || !DeskKey.LooksLikeKey(key)
        || identities.FindByOwner(DeskKey.Hash(key)) is null)
    {
        return false;
    }

    ownerHash = DeskKey.Hash(key);
    return true;
}

/// <summary>
/// Resolve the identity for a desk cookie that already has one. Letter reads
/// use this; letter writes also require the request header.
/// </summary>
/// <param name="context">The current request.</param>
/// <param name="identities">The identity store.</param>
/// <param name="identity">The caller's identity on success.</param>
/// <returns>True when the cookie names a desk that has an identity.</returns>
static bool TryCaller(HttpContext context, IdentityStore identities, out PublicIdentity identity)
{
    identity = null!;
    if (!context.Request.Cookies.TryGetValue(DeskKey.CookieName, out var key)
        || !DeskKey.LooksLikeKey(key))
    {
        return false;
    }

    var found = identities.FindByOwner(DeskKey.Hash(key));
    if (found is null)
    {
        return false;
    }

    identity = found;
    return true;
}

/// <summary>
/// Read a ciphertext property as base64url of 16 to 16000 bytes. A missing
/// request header, a root that is not an object, a missing or non-string
/// ciphertext, or JSON that will not parse returns null. Those cases are a
/// bad request, not a server error.
/// </summary>
/// <param name="context">The current request. The body is read from it.</param>
/// <returns>The decoded bytes, or null when the request fails the gate or the shape check.</returns>
static async Task<byte[]?> ReadCipherBlob(HttpContext context)
{
    if (!HasRequestHeader(context))
    {
        return null;
    }

    var posted = await ReadBody(context.Request, 24_000);
    if (posted is null)
    {
        return null;
    }

    try
    {
        using var document = JsonDocument.Parse(posted);
        if (document.RootElement.ValueKind != JsonValueKind.Object
            || !document.RootElement.TryGetProperty("ciphertext", out var cipher)
            || cipher.ValueKind != JsonValueKind.String)
        {
            return null;
        }

        var text = cipher.GetString() ?? "";
        if (!BytesCodec.TryBase64UrlRange(text, 16, 16_000, out var bytes))
        {
            return null;
        }

        return bytes;
    }
    catch (JsonException)
    {
        return null;
    }
}

/// <summary>
/// JSON object wrapping stored ciphertext as base64url.
/// </summary>
/// <param name="bytes">The stored ciphertext.</param>
/// <returns>JSON with a ciphertext field.</returns>
static string BlobBody(byte[] bytes)
{
    var sb = new StringBuilder();
    sb.Append("{\"ciphertext\":");
    DocumentJson.AppendQuoted(sb, BytesCodec.Base64Url(bytes));
    sb.Append('}');
    return sb.ToString();
}

/// <summary>
/// Parse a new letter: recipient id, permission, content hash, a signature of
/// 64 to 96 bytes, and an envelope object. The recipient has to be non-empty
/// and the envelope text longer than two characters. A root that is not an
/// object, a field that is missing or not a string, or an envelope that is not
/// an object is refused instead of being stored.
/// </summary>
/// <param name="json">The posted body.</param>
/// <param name="to">The recipient public id on success.</param>
/// <param name="mode">The permission on success.</param>
/// <param name="hash">The content hash on success.</param>
/// <param name="signature">The permission signature on success.</param>
/// <param name="envelope">The envelope JSON on success.</param>
/// <returns>True when every field has the expected shape.</returns>
static bool TryLetterCreate(
    string json,
    out string to,
    out PermissionMode mode,
    out string hash,
    out byte[] signature,
    out string envelope)
{
    to = "";
    mode = PermissionMode.Read;
    hash = "";
    signature = [];
    envelope = "";
    try
    {
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object
            || !root.TryGetProperty("toPublicId", out var toElement)
            || toElement.ValueKind != JsonValueKind.String
            || !root.TryGetProperty("permission", out var permissionElement)
            || permissionElement.ValueKind != JsonValueKind.String
            || !MailStore.TryMode(permissionElement.GetString(), out mode)
            || !root.TryGetProperty("contentHash", out var hashElement)
            || hashElement.ValueKind != JsonValueKind.String
            || !root.TryGetProperty("signature", out var signatureElement)
            || signatureElement.ValueKind != JsonValueKind.String
            || !BytesCodec.TryBase64UrlRange(signatureElement.GetString() ?? "", 64, 96, out signature)
            || !root.TryGetProperty("envelope", out var envelopeElement)
            || envelopeElement.ValueKind != JsonValueKind.Object)
        {
            return false;
        }

        to = toElement.GetString() ?? "";
        hash = hashElement.GetString() ?? "";
        envelope = envelopeElement.GetRawText();
        return to.Length > 0 && envelope.Length > 2;
    }
    catch (JsonException)
    {
        return false;
    }
}

/// <summary>
/// Parse an optional letter update. A root that is not an object, a permission,
/// holder, or content hash that is not a string, an envelope that is not an
/// object, sections that are not an array, or a section that is not an object
/// with string author, hash, and signature fields fails the read. A ciphertext
/// that is present and not a string fails the read too. Other fields stay null
/// when absent. An editor signature that is not a string fails the read, and
/// one that does not decode is left null.
/// </summary>
/// <param name="json">The posted body.</param>
/// <param name="holder">The next holder, or null when the field is absent.</param>
/// <param name="envelope">The next envelope JSON, or null when the field is absent.</param>
/// <param name="sections">The next sections, or null when the field is absent.</param>
/// <param name="hash">The next content hash, or null when the field is absent.</param>
/// <param name="editorSignature">The editor signature when it decoded, otherwise null.</param>
/// <param name="mode">The named permission when it parsed, otherwise null.</param>
/// <returns>True when the body is an object and every present field has the expected shape.</returns>
static bool TryLetterUpdate(
    string json,
    out string? holder,
    out string? envelope,
    out List<LetterSection>? sections,
    out string? hash,
    out byte[]? editorSignature,
    out PermissionMode? mode)
{
    holder = null;
    envelope = null;
    sections = null;
    hash = null;
    editorSignature = null;
    mode = null;
    try
    {
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object)
        {
            return false;
        }

        if (root.TryGetProperty("holderPublicId", out var holderValue))
        {
            if (holderValue.ValueKind != JsonValueKind.String)
            {
                return false;
            }

            holder = holderValue.GetString();
        }

        if (root.TryGetProperty("envelope", out var envelopeValue))
        {
            if (envelopeValue.ValueKind != JsonValueKind.Object)
            {
                return false;
            }

            envelope = envelopeValue.GetRawText();
        }

        if (root.TryGetProperty("contentHash", out var hashValue))
        {
            if (hashValue.ValueKind != JsonValueKind.String)
            {
                return false;
            }

            hash = hashValue.GetString();
        }

        if (root.TryGetProperty("permission", out var modeValue))
        {
            if (modeValue.ValueKind != JsonValueKind.String)
            {
                return false;
            }

            if (MailStore.TryMode(modeValue.GetString(), out var parsed))
            {
                mode = parsed;
            }
        }

        if (root.TryGetProperty("editorSignature", out var editorValue))
        {
            if (editorValue.ValueKind != JsonValueKind.String)
            {
                return false;
            }

            if (BytesCodec.TryBase64UrlRange(editorValue.GetString() ?? "", 64, 96, out var editorBytes))
            {
                editorSignature = editorBytes;
            }
        }

        if (root.TryGetProperty("sections", out var sectionValue))
        {
            if (sectionValue.ValueKind != JsonValueKind.Array)
            {
                return false;
            }

            sections = [];
            foreach (var item in sectionValue.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object
                    || !item.TryGetProperty("authorPublicId", out var authorValue)
                    || authorValue.ValueKind != JsonValueKind.String
                    || !PublicId.TryBare(authorValue.GetString() ?? "", out var author)
                    || !item.TryGetProperty("sectionHash", out var sectionHashValue)
                    || sectionHashValue.ValueKind != JsonValueKind.String
                    || !item.TryGetProperty("signature", out var signatureValue)
                    || signatureValue.ValueKind != JsonValueKind.String
                    || !BytesCodec.TryBase64UrlRange(signatureValue.GetString() ?? "", 64, 96, out var sectionSignature))
                {
                    return false;
                }

                var sectionHash = sectionHashValue.GetString() ?? "";
                var cipher = "";
                if (item.TryGetProperty("ciphertext", out var cipherValue))
                {
                    if (cipherValue.ValueKind != JsonValueKind.String)
                    {
                        return false;
                    }

                    cipher = cipherValue.GetString() ?? "";
                }

                sections.Add(new LetterSection(author, sectionHash, sectionSignature, cipher));
            }
        }

        return true;
    }
    catch (JsonException)
    {
        return false;
    }
}

/// <summary>
/// Parse a rekey body: an envelope object and sectionCiphertexts as an array
/// of strings. A root that is not an object fails the read instead of becoming
/// a server error. The envelope has to be a JSON object longer than two characters.
/// </summary>
/// <param name="json">The posted body.</param>
/// <param name="envelope">The envelope JSON on success.</param>
/// <param name="ciphers">The section ciphertexts on success.</param>
/// <returns>True when the envelope and the ciphertext list have the expected shape.</returns>
static bool TryRekey(string json, out string envelope, out List<string> ciphers)
{
    envelope = "";
    ciphers = [];
    try
    {
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object
            || !root.TryGetProperty("envelope", out var envelopeValue)
            || envelopeValue.ValueKind != JsonValueKind.Object)
        {
            return false;
        }

        envelope = envelopeValue.GetRawText();
        if (!root.TryGetProperty("sectionCiphertexts", out var list) || list.ValueKind != JsonValueKind.Array)
        {
            return false;
        }

        foreach (var item in list.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String)
            {
                return false;
            }

            ciphers.Add(item.GetString() ?? "");
        }

        return envelope.Length > 2;
    }
    catch (JsonException)
    {
        return false;
    }
}

/// <summary>
/// JSON object listing letters. Public ids are written dashed when they format
/// and blank when they do not, and envelopes and section JSON are appended raw.
/// </summary>
/// <param name="rows">Letters this identity owns or holds.</param>
/// <returns>JSON with a letters array.</returns>
static string LetterList(IReadOnlyList<LetterRow> rows)
{
    var sb = new StringBuilder();
    sb.Append("{\"letters\":[");
    for (var i = 0; i < rows.Count; i++)
    {
        if (i > 0)
        {
            sb.Append(',');
        }

        var row = rows[i];
        sb.Append("{\"id\":");
        DocumentJson.AppendQuoted(sb, row.Id);
        sb.Append(",\"ownerPublicId\":");
        DocumentJson.AppendQuoted(sb, PublicId.TryFormat(row.OwnerPublicId, out var ownerId) ? ownerId : "");
        sb.Append(",\"holderPublicId\":");
        DocumentJson.AppendQuoted(sb, PublicId.TryFormat(row.HolderPublicId, out var holderId) ? holderId : "");
        sb.Append(",\"permission\":");
        DocumentJson.AppendQuoted(sb, MailStore.ModeName(row.Mode));
        sb.Append(",\"contentHash\":");
        DocumentJson.AppendQuoted(sb, row.ContentHash);
        sb.Append(",\"inFlight\":");
        sb.Append(row.InFlight ? "true" : "false");
        sb.Append(",\"peerPublicId\":");
        DocumentJson.AppendQuoted(sb, PublicId.TryFormat(row.PeerPublicId, out var peerId) ? peerId : "");
        sb.Append(",\"envelope\":");
        sb.Append(row.Envelope);
        sb.Append(",\"sections\":");
        sb.Append(MailStore.SectionsJson(row.Sections));
        sb.Append('}');
    }

    sb.Append("]}");
    return sb.ToString();
}

/// <summary>
/// Partial marker for the top-level app, so tests can host it. The routes are the statements above.
/// </summary>
public partial class Program
{
}
