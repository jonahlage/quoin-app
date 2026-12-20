using System.Buffers.Binary;
using System.Text.Json;
using System.Text.Json.Nodes;
using Fido2NetLib;
using Fido2NetLib.Objects;
using Fido2NetLib.Serialization;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Quoin;

/// <summary>
/// The outcome of a passkey sign-in. Rotation is set when the desk was rotated;
/// otherwise Error is the code the route returns and Reason is what was logged.
/// </summary>
/// <param name="Rotation">The new desk secrets and drafts, or null on failure.</param>
/// <param name="Error">The error code the route returns. Empty on success.</param>
/// <param name="Reason">The reason written to the log. Empty on success.</param>
public sealed record SignInResult(DeskRotation? Rotation, string Error, string Reason);

/// <summary>
/// Registers a platform passkey for a desk and later signs that desk back in.
/// Challenges live in the ceremony cache, and the relying party id and origin come from configuration.
/// </summary>
public sealed class PasskeyCeremony
{
    /// <summary>Relying party id used when Quoin:PasskeyRpId is missing or blank.</summary>
    public const string DefaultRelyingPartyId = "localhost";

    /// <summary>Origin used when Quoin:PasskeyOrigin is missing or blank.</summary>
    public const string DefaultOrigin = "http://localhost:5173";

    private const string AttachKind = "attach";
    private const string SignKind = "sign";

    private readonly CredentialStore _store;
    private readonly CeremonyCache _cache;
    private readonly ILogger<PasskeyCeremony> _logger;
    private readonly Fido2 _fido2;

    /// <summary>The relying party id this process will accept.</summary>
    public string RelyingPartyId { get; }

    /// <summary>The only origin this process will accept on a passkey ceremony.</summary>
    public string Origin { get; }

    /// <summary>
    /// Forward to the configuration constructor with no settings, so the relying
    /// party and origin stay on localhost.
    /// </summary>
    /// <param name="store">The credential store.</param>
    /// <param name="cache">The in-memory challenge cache.</param>
    /// <param name="logger">Where registration and sign-in failures are written.</param>
    public PasskeyCeremony(CredentialStore store, CeremonyCache cache, ILogger<PasskeyCeremony> logger)
        : this(store, cache, logger, configuration: null)
    {
    }

    /// <summary>
    /// Read Quoin:PasskeyRpId and Quoin:PasskeyOrigin, and use the localhost
    /// defaults when a setting is missing or blank. The timeout and the clock-skew
    /// allowance are both five minutes, the challenge is 32 bytes, and only this origin is accepted.
    /// </summary>
    /// <param name="store">The credential store.</param>
    /// <param name="cache">The in-memory challenge cache.</param>
    /// <param name="logger">Where registration and sign-in failures are written.</param>
    /// <param name="configuration">Host configuration, or null to keep the localhost defaults.</param>
    public PasskeyCeremony(
        CredentialStore store,
        CeremonyCache cache,
        ILogger<PasskeyCeremony> logger,
        IConfiguration? configuration)
    {
        _store = store;
        _cache = cache;
        _logger = logger;
        RelyingPartyId = ReadSetting(configuration, "Quoin:PasskeyRpId", DefaultRelyingPartyId);
        Origin = ReadSetting(configuration, "Quoin:PasskeyOrigin", DefaultOrigin);
        _fido2 = new Fido2(new Fido2Configuration
        {
            RPID = RelyingPartyId,
            RPName = "Quoin",
            Origins = new HashSet<string> { Origin },
            Timeout = 300_000,
            TimestampDriftTolerance = 300_000,
            ChallengeSize = 32
        });
    }

    /// <summary>
    /// Return the trimmed value of a setting, or the fallback when it is missing or blank.
    /// </summary>
    /// <param name="configuration">Host configuration, or null.</param>
    /// <param name="key">The setting name.</param>
    /// <param name="fallback">The value used when the setting is missing or blank.</param>
    /// <returns>The trimmed setting, or the fallback.</returns>
    private static string ReadSetting(IConfiguration? configuration, string key, string fallback)
    {
        var value = configuration?[key];
        return string.IsNullOrWhiteSpace(value) ? fallback : value.Trim();
    }

    /// <summary>
    /// Ask for a new platform passkey on a desk that does not have one. Resident
    /// key and user verification are required, attestation is not collected, and
    /// the user handle is the owner key hash. A desk that already has a credential gets null.
    /// </summary>
    /// <param name="ownerKeyHash">The desk hash that will own the new credential.</param>
    /// <returns>The options JSON for the browser, or null when the desk already has a passkey or the challenge cannot be cached.</returns>
    public string? BeginAttach(string ownerKeyHash)
    {
        if (_store.HasOwner(ownerKeyHash))
        {
            return null;
        }

        var options = _fido2.RequestNewCredential(new RequestNewCredentialParams
        {
            User = new Fido2User
            {
                Id = Convert.FromHexString(ownerKeyHash),
                Name = "desk",
                DisplayName = "Quoin"
            },
            ExcludeCredentials = [],
            AuthenticatorSelection = new AuthenticatorSelection
            {
                AuthenticatorAttachment = AuthenticatorAttachment.Platform,
                ResidentKey = ResidentKeyRequirement.Required,
                UserVerification = UserVerificationRequirement.Required
            },
            AttestationPreference = AttestationConveyancePreference.None,
            PubKeyCredParams = PubKeyCredParam.Defaults
        });
        return Remember(AttachKind, options.ToJson(), ownerKeyHash);
    }

    /// <summary>
    /// Check the attestation against the options cached for this desk, then store
    /// the credential id, public key, and sign count. A challenge issued for
    /// another desk is rejected, as is a credential id already in the store.
    /// When the body will not parse, clientExtensionResults is removed and the read is tried once more.
    /// </summary>
    /// <param name="ownerKeyHash">The desk hash that started the registration.</param>
    /// <param name="body">The attestation JSON from the browser.</param>
    /// <returns>True when the credential was stored on this desk.</returns>
    public async Task<bool> CompleteAttach(string ownerKeyHash, string body)
    {
        var attestation = ReadCredential(body, ReadAttestation, out var extensionProblem);
        if (extensionProblem is not null)
        {
            _logger.LogWarning("Passkey registration ignored unreadable clientExtensionResults: {Reason}", extensionProblem);
        }

        if (attestation?.Response?.ClientDataJson is null || attestation.RawId is null || attestation.RawId.Length == 0)
        {
            _logger.LogWarning(
                "Passkey registration failed: {Reason}",
                extensionProblem is null ? "attestation body is not a credential" : "attestation body is not a credential: " + extensionProblem);
            return false;
        }

        var challenge = ChallengeFromClientData(attestation.Response.ClientDataJson);
        if (challenge is null || !_cache.TryTake(AttachKind, challenge, ownerKeyHash, out var optionsJson))
        {
            return false;
        }

        var options = CredentialCreateOptions.FromJson(optionsJson);
        if (options is null)
        {
            return false;
        }

        try
        {
            var credential = await _fido2.MakeNewCredentialAsync(new MakeNewCredentialParams
            {
                AttestationResponse = attestation,
                OriginalOptions = options,
                IsCredentialIdUniqueToUserCallback = (args, _) =>
                {
                    var id = args.CredentialId;
                    var unique = id is not null && id.Length > 0 && !_store.CredentialIdExists(id);
                    return Task.FromResult(unique);
                }
            });
            if (credential?.Id is null || credential.PublicKey is null || credential.Id.Length == 0 || credential.PublicKey.Length == 0)
            {
                return false;
            }

            return _store.Attach(ownerKeyHash, credential.Id, credential.PublicKey, credential.SignCount);
        }
        catch (Exception ex) when (ex is Fido2VerificationException or ArgumentException or JsonException)
        {
            _logger.LogWarning("Passkey registration failed: {Reason}", DescribeVerification(ex));
            return false;
        }
    }

    /// <summary>
    /// Start a discoverable assertion. The allow-list is empty so the authenticator
    /// chooses the passkey, user verification is required, and the cached options
    /// are not tied to a desk because the credential will name the owner.
    /// </summary>
    /// <returns>The options JSON for the browser, or null when the challenge cannot be cached.</returns>
    public string? BeginSignIn()
    {
        var options = _fido2.GetAssertionOptions(new GetAssertionOptionsParams
        {
            AllowedCredentials = [],
            UserVerification = UserVerificationRequirement.Required
        });
        return Remember(SignKind, options.ToJson(), null);
    }

    /// <summary>
    /// Verify an assertion against the stored public key and the cached sign-in
    /// options, then rotate the desk. An unknown credential, a bad challenge, or
    /// a counter the store rejects comes back as a failure and does not rotate.
    /// </summary>
    /// <param name="body">The assertion JSON from the browser.</param>
    /// <returns>A rotation on success, or an error code and a logged reason.</returns>
    public async Task<SignInResult> CompleteSignIn(string body)
    {
        var assertion = ReadCredential(body, ReadAssertion, out var extensionProblem);
        if (extensionProblem is not null)
        {
            _logger.LogWarning("Sign-in ignored unreadable clientExtensionResults: {Reason}", extensionProblem);
        }

        if (assertion?.Response?.ClientDataJson is null || assertion.RawId is null || assertion.RawId.Length == 0)
        {
            return Fail(extensionProblem is null
                ? "assertion body is not a credential"
                : "assertion body is not a credential: " + extensionProblem);
        }

        var stored = _store.Find(assertion.RawId);
        if (stored is null)
        {
            return Fail("unknown credential", "unknown_credential");
        }

        var challenge = ChallengeFromClientData(assertion.Response.ClientDataJson);
        var challengeReason = "challenge missing";
        if (challenge is null || !_cache.TryTake(SignKind, challenge, null, out var optionsJson, out challengeReason))
        {
            return Fail(challenge is null ? "challenge missing" : challengeReason);
        }

        var options = AssertionOptions.FromJson(optionsJson);
        if (options is null)
        {
            return Fail("challenge missing");
        }

        if (stored.SignCount < 0 || stored.SignCount > uint.MaxValue)
        {
            return Fail("counter");
        }

        try
        {
            var credentialId = assertion.RawId;
            // A zero count is an authenticator that does not implement counters.
            // Passing the stored count makes Fido2 reject that passkey forever.
            var assertedCount = ReadSignCount(assertion.Response.AuthenticatorData);
            var storedCounter = assertedCount == 0 ? 0u : (uint)stored.SignCount;
            var result = await _fido2.MakeAssertionAsync(new MakeAssertionParams
            {
                AssertionResponse = assertion,
                OriginalOptions = options,
                StoredPublicKey = stored.PublicKey,
                StoredSignatureCounter = storedCounter,
                IsUserHandleOwnerOfCredentialIdCallback = (args, _) =>
                {
                    // One credential id is one desk. The user handle is not a second account.
                    var id = args.CredentialId;
                    var owns = id is not null && id.AsSpan().SequenceEqual(credentialId);
                    return Task.FromResult(owns);
                }
            });
            if (result is null || !CredentialStore.CounterAccepted(stored.SignCount, result.SignCount))
            {
                return Fail("counter");
            }

            var rotation = _store.Rotate(credentialId, result.SignCount);
            if (rotation is null)
            {
                return Fail("counter");
            }

            return new SignInResult(rotation, "", "");
        }
        catch (Exception ex) when (ex is Fido2VerificationException or ArgumentException or JsonException)
        {
            return Fail(DescribeVerification(ex));
        }
    }

    /// <summary>
    /// Read the big-endian sign counter at byte 33 of authenticator data.
    /// A buffer shorter than 37 bytes has no counter, so this returns null.
    /// </summary>
    /// <param name="authenticatorData">The authenticator data from the assertion, or null.</param>
    /// <returns>The counter, or null when the buffer is too short.</returns>
    internal static uint? ReadSignCount(byte[]? authenticatorData)
    {
        if (authenticatorData is null || authenticatorData.Length < 37)
        {
            return null;
        }

        return BinaryPrimitives.ReadUInt32BigEndian(authenticatorData.AsSpan(33, 4));
    }

    /// <summary>
    /// Label a Fido2 failure as an origin mismatch, an rpId mismatch, a counter
    /// problem, or a generic Fido2 error, and append the clipped exception text.
    /// </summary>
    /// <param name="ex">The verification exception.</param>
    /// <returns>A short reason for the log. The credential id is not included.</returns>
    internal static string DescribeVerification(Exception ex)
    {
        var message = ex.Message ?? "";
        if (message.Contains("origin", StringComparison.OrdinalIgnoreCase))
        {
            return "origin mismatch: " + Clip(message);
        }

        if (message.Contains("rp id", StringComparison.OrdinalIgnoreCase)
            || message.Contains("rpid", StringComparison.OrdinalIgnoreCase))
        {
            return "rpId mismatch: " + Clip(message);
        }

        if (message.Contains("counter", StringComparison.OrdinalIgnoreCase)
            || message.Contains("signcount", StringComparison.OrdinalIgnoreCase))
        {
            return "counter: " + Clip(message);
        }

        return "fido2: " + Clip(message);
    }

    /// <summary>
    /// Log the reason and return a sign-in result with no rotation. The error
    /// code defaults to bad_request; an unknown credential passes its own code.
    /// </summary>
    /// <param name="reason">The reason written to the log.</param>
    /// <param name="error">The error code the route returns.</param>
    /// <returns>A failed sign-in result.</returns>
    private SignInResult Fail(string reason, string error = "bad_request")
    {
        _logger.LogWarning("Sign-in failed: {Reason}", reason);
        return new SignInResult(null, error, reason);
    }

    /// <summary>
    /// Cut a message at 180 characters so a logged reason stays one field.
    /// </summary>
    /// <param name="message">The exception text.</param>
    /// <returns>The same text, or the first 180 characters.</returns>
    private static string Clip(string message)
    {
        return message.Length <= 180 ? message : message[..180];
    }

    /// <summary>
    /// Cache the ceremony options under the challenge they carry, and return that
    /// JSON for the browser. Returns null when the challenge is missing or not an accepted shape.
    /// </summary>
    /// <param name="kind">Attach or sign.</param>
    /// <param name="optionsJson">The options JSON Fido2 produced.</param>
    /// <param name="ownerKeyHash">The desk for registration, or null for sign-in.</param>
    /// <returns>The same options JSON, or null when the challenge cannot be cached.</returns>
    private string? Remember(string kind, string optionsJson, string? ownerKeyHash)
    {
        var challenge = ChallengeFromOptions(optionsJson);
        if (challenge is null)
        {
            return null;
        }

        _cache.Put(kind, challenge, optionsJson, ownerKeyHash);
        return optionsJson;
    }

    /// <summary>
    /// Read the challenge string out of options JSON this server is about to cache.
    /// Missing, non-text, or unreadable JSON returns null.
    /// </summary>
    /// <param name="optionsJson">The options JSON.</param>
    /// <returns>The accepted challenge, or null.</returns>
    private static string? ChallengeFromOptions(string optionsJson)
    {
        try
        {
            using var document = JsonDocument.Parse(optionsJson);
            if (!document.RootElement.TryGetProperty("challenge", out var challenge)
                || challenge.ValueKind != JsonValueKind.String)
            {
                return null;
            }

            return AcceptedChallenge(challenge.GetString());
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// Read the challenge the authenticator echoed inside clientDataJSON.
    /// Missing, non-text, or unreadable JSON returns null.
    /// </summary>
    /// <param name="clientDataJson">The client data bytes from the authenticator.</param>
    /// <returns>The accepted challenge, or null.</returns>
    private static string? ChallengeFromClientData(byte[] clientDataJson)
    {
        try
        {
            using var document = JsonDocument.Parse(clientDataJson);
            if (!document.RootElement.TryGetProperty("challenge", out var challenge)
                || challenge.ValueKind != JsonValueKind.String)
            {
                return null;
            }

            return AcceptedChallenge(challenge.GetString());
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// Keep a challenge only when it is 16 to 128 characters of base64url.
    /// Anything else is rejected so it cannot be used as a cache key.
    /// </summary>
    /// <param name="challenge">The candidate challenge.</param>
    /// <returns>The same challenge, or null when it is not an accepted shape.</returns>
    private static string? AcceptedChallenge(string? challenge)
    {
        if (challenge is null || challenge.Length is < 16 or > 128)
        {
            return null;
        }

        foreach (var c in challenge)
        {
            var ok = c is >= 'A' and <= 'Z'
                or >= 'a' and <= 'z'
                or >= '0' and <= '9'
                or '-' or '_';
            if (!ok)
            {
                return null;
            }
        }

        return challenge;
    }

    /// <summary>
    /// Deserialize a WebAuthn response. When the JSON fails, the extension fault
    /// is noted and the parse is retried with clientExtensionResults removed.
    /// </summary>
    /// <typeparam name="T">The attestation or assertion type.</typeparam>
    /// <param name="json">The posted body.</param>
    /// <param name="read">The deserializer for that type.</param>
    /// <param name="extensionProblem">A clipped parse error when the first read failed, otherwise null.</param>
    /// <returns>The credential, or null when both reads fail.</returns>
    private static T? ReadCredential<T>(string json, Func<string, T?> read, out string? extensionProblem) where T : class
    {
        extensionProblem = null;
        try
        {
            return read(json);
        }
        catch (JsonException ex)
        {
            extensionProblem = ExtensionProblem(ex, json);
        }

        var stripped = WithoutClientExtensions(json);
        if (stripped is null)
        {
            return null;
        }

        try
        {
            return read(stripped);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// A clipped parse error, prefixed with the PRF field that was not a JSON
    /// value when that field is what broke the read.
    /// </summary>
    /// <param name="ex">The parse exception.</param>
    /// <param name="json">The posted body, used to name a bad PRF field.</param>
    /// <returns>The clipped reason.</returns>
    private static string ExtensionProblem(JsonException ex, string json)
    {
        var where = ExtensionFault(json);
        var message = Clip(ex.Message);
        return where is null ? message : where + ": " + message;
    }

    /// <summary>
    /// Return prf.results.first or prf.results.second when that node is present
    /// and is not a JSON value. An object or an array lands here; a plain value does not.
    /// </summary>
    /// <param name="json">The posted body.</param>
    /// <returns>The field name, or null when neither PRF result is a non-value node.</returns>
    private static string? ExtensionFault(string json)
    {
        try
        {
            var results = JsonNode.Parse(json)?["clientExtensionResults"]?["prf"]?["results"];
            if (results?["first"] is JsonNode first && first is not JsonValue)
            {
                return "prf.results.first";
            }

            if (results?["second"] is JsonNode second && second is not JsonValue)
            {
                return "prf.results.second";
            }
        }
        catch (JsonException)
        {
            return null;
        }

        return null;
    }

    /// <summary>
    /// Remove clientExtensionResults and return the rest of the JSON.
    /// Returns null when the property is absent, the root is not an object, or the text will not parse.
    /// </summary>
    /// <param name="json">The posted body.</param>
    /// <returns>The JSON without clientExtensionResults, or null.</returns>
    private static string? WithoutClientExtensions(string json)
    {
        try
        {
            var node = JsonNode.Parse(json);
            if (node is not JsonObject obj || !obj.ContainsKey("clientExtensionResults"))
            {
                return null;
            }

            obj.Remove("clientExtensionResults");
            return obj.ToJsonString();
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// Deserialize a registration response into an attestation object.
    /// </summary>
    /// <param name="json">The attestation JSON.</param>
    /// <returns>The attestation, or null when the deserializer returns null.</returns>
    private static AuthenticatorAttestationRawResponse? ReadAttestation(string json)
    {
        return JsonSerializer.Deserialize<AuthenticatorAttestationRawResponse>(json);
    }

    /// <summary>
    /// Deserialize an assertion with the source-generated Fido2 contract.
    /// </summary>
    /// <param name="json">The assertion JSON.</param>
    /// <returns>The assertion, or null when the deserializer returns null.</returns>
    private static AuthenticatorAssertionRawResponse? ReadAssertion(string json)
    {
        return JsonSerializer.Deserialize(json, FidoModelSerializerContext.Default.AuthenticatorAssertionRawResponse);
    }
}
