using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Quoin.Tests;

/// <summary>
/// Mirrors web/src/vault.ts so tests can build ciphertext the server will store
/// and can open it again. The server never calls this.
/// </summary>
internal static class TestVault
{
    /// <summary>HKDF salt used when wrapping a content key, matching the browser.</summary>
    private static readonly byte[] WrapSalt = Encoding.UTF8.GetBytes("quoin-wrap-salt-v1");

    /// <summary>HKDF info label used when wrapping a content key, matching the browser.</summary>
    private static readonly byte[] WrapInfo = Encoding.UTF8.GetBytes("quoin-scroll-key-v1");

    /// <summary>
    /// One traveler's encryption and signing keys, plus the public id derived from the encryption SPKI.
    /// </summary>
    internal sealed class Material : IDisposable
    {
        /// <summary>
        /// Hold the keys and public material a test already created.
        /// </summary>
        /// <param name="enc">The P-256 encryption key. This object disposes it.</param>
        /// <param name="sign">The P-256 signing key. This object disposes it.</param>
        /// <param name="encSpki">SubjectPublicKeyInfo of <paramref name="enc"/>.</param>
        /// <param name="signSpki">SubjectPublicKeyInfo of <paramref name="sign"/>.</param>
        /// <param name="publicId">The bare public id derived from <paramref name="encSpki"/>.</param>
        public Material(ECDiffieHellman enc, ECDsa sign, byte[] encSpki, byte[] signSpki, string publicId)
        {
            Enc = enc;
            Sign = sign;
            EncSpki = encSpki;
            SignSpki = signSpki;
            PublicId = publicId;
        }

        /// <summary>The encryption key used to wrap and unwrap content keys.</summary>
        public ECDiffieHellman Enc { get; }

        /// <summary>The signing key used to sign permission and section bytes.</summary>
        public ECDsa Sign { get; }

        /// <summary>Encryption public key as SPKI bytes.</summary>
        public byte[] EncSpki { get; }

        /// <summary>Signing public key as SPKI bytes.</summary>
        public byte[] SignSpki { get; }

        /// <summary>Bare 16-character public id derived from <see cref="EncSpki"/>.</summary>
        public string PublicId { get; }

        /// <summary>
        /// The identity body the register route accepts: both public keys as base64url.
        /// </summary>
        /// <returns>JSON with <c>encPublicKey</c> and <c>signPublicKey</c>. Private keys are not included.</returns>
        public string RegisterJson()
        {
            return "{\"encPublicKey\":\"" + BytesCodec.Base64Url(EncSpki) + "\",\"signPublicKey\":\"" + BytesCodec.Base64Url(SignSpki) + "\"}";
        }

        /// <summary>
        /// Dispose the encryption and signing keys.
        /// </summary>
        /// <remarks>
        /// Side effects: releases the two key handles this material owns.
        /// </remarks>
        public void Dispose()
        {
            Enc.Dispose();
            Sign.Dispose();
        }
    }

    /// <summary>
    /// A draft envelope a test can open again, with the owner keys kept.
    /// </summary>
    internal sealed class Protected
    {
        /// <summary>The owner who can open <see cref="Envelope"/>.</summary>
        public required Material Owner { get; init; }

        /// <summary>The plaintext that was encrypted.</summary>
        public required string Plaintext { get; init; }

        /// <summary>The canonical draft envelope JSON the server will store.</summary>
        public required string Envelope { get; init; }
    }

    /// <summary>
    /// A seal request plus the link key a test needs to open the frozen copy and the marks.
    /// </summary>
    internal sealed class SealedSample
    {
        /// <summary>The plaintext that was sealed.</summary>
        public required string Plaintext { get; init; }

        /// <summary>The JSON body posted to the seal route.</summary>
        public required string RequestJson { get; init; }

        /// <summary>The canonical link envelope stored on the edition.</summary>
        public required string Envelope { get; init; }

        /// <summary>The 32-byte key that opens <see cref="Envelope"/> and marks.</summary>
        public required byte[] LinkKey { get; init; }

        /// <summary>Lowercase hex SHA-256 of <see cref="Plaintext"/>.</summary>
        public required string ContentHash { get; init; }

        /// <summary>The owner whose wrap can recover <see cref="LinkKey"/>.</summary>
        public required Material Owner { get; init; }

        /// <summary>Page count written on the seal request.</summary>
        public required int PageCount { get; init; }

        /// <summary>Sheet thickness written on the seal request.</summary>
        public required decimal Thickness { get; init; }
    }

    /// <summary>
    /// A fresh P-256 encryption key and signing key. The public id follows the encryption SPKI, matching the browser.
    /// </summary>
    /// <returns>New material. The caller disposes it.</returns>
    /// <remarks>
    /// Side effects: allocates two key handles.
    /// </remarks>
    public static Material Create()
    {
        var enc = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var sign = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var encSpki = enc.PublicKey.ExportSubjectPublicKeyInfo();
        var signSpki = sign.ExportSubjectPublicKeyInfo();
        return new Material(enc, sign, encSpki, signSpki, PublicId.FromSpki(encSpki));
    }

    /// <summary>
    /// A draft envelope the server will store and nobody can open. Shape checks do not need the plaintext.
    /// </summary>
    /// <returns>Canonical draft envelope JSON.</returns>
    /// <exception cref="InvalidOperationException">Thrown when the server's shape check rejects the envelope.</exception>
    public static string OpaqueDraft()
    {
        return CipherEnvelope.TryDraft(WriteDraft(BytesCodec.Base64Url(RandomCipher()), BytesCodec.Base64Url(RandomIv()), [OpaqueWrap()]), out var canonical)
            ? canonical
            : throw new InvalidOperationException("Opaque draft was rejected.");
    }

    /// <summary>
    /// Encrypt plaintext to one owner the way the browser seals a draft, and keep the keys so a test can open it.
    /// </summary>
    /// <param name="plaintext">The document text to encrypt.</param>
    /// <param name="owner">Existing owner keys, or null to create a new pair.</param>
    /// <returns>The owner, plaintext, and canonical envelope.</returns>
    /// <exception cref="InvalidOperationException">Thrown when the server's shape check rejects the envelope.</exception>
    /// <remarks>
    /// Side effects: may allocate a new <see cref="Material"/> when <paramref name="owner"/> is null. That material is not disposed here.
    /// </remarks>
    public static Protected Protect(string plaintext, Material? owner = null)
    {
        var material = owner ?? Create();
        var contentKey = RandomNumberGenerator.GetBytes(32);
        var (iv, cipher) = Aes(contentKey, Encoding.UTF8.GetBytes(plaintext));
        // The content key is wrapped to the owner; the envelope itself holds only ciphertext.
        var wrap = WrapKey(contentKey, material);
        var json = WriteDraft(BytesCodec.Base64Url(cipher), BytesCodec.Base64Url(iv), [wrap]);
        if (!CipherEnvelope.TryDraft(json, out var canonical))
        {
            throw new InvalidOperationException("Protected draft was rejected.");
        }

        return new Protected { Owner = material, Plaintext = plaintext, Envelope = canonical };
    }

    /// <summary>
    /// Decrypt a draft envelope with the owner's key. Throws when no wrap matches that public id.
    /// </summary>
    /// <param name="envelopeJson">Canonical or stored draft envelope JSON.</param>
    /// <param name="owner">The traveler whose wrap should open the content key.</param>
    /// <returns>The UTF-8 plaintext.</returns>
    /// <exception cref="InvalidOperationException">Thrown when no wrap matches <paramref name="owner"/>.</exception>
    public static string OpenDraft(string envelopeJson, Material owner)
    {
        using var document = JsonDocument.Parse(envelopeJson);
        var root = document.RootElement;
        var iv = BytesOf(root.GetProperty("iv").GetString() ?? "");
        var cipher = BytesOf(root.GetProperty("ciphertext").GetString() ?? "");
        byte[]? contentKey = null;
        foreach (var wrap in root.GetProperty("wraps").EnumerateArray())
        {
            if (wrap.GetProperty("publicId").GetString() != owner.PublicId)
            {
                continue;
            }

            contentKey = Unwrap(wrap, owner);
        }

        if (contentKey is null)
        {
            throw new InvalidOperationException("No wrap for this key.");
        }

        return Encoding.UTF8.GetString(OpenAes(contentKey, iv, cipher));
    }

    /// <summary>
    /// Build a seal request for plaintext, with the link key kept so a test can read the frozen copy and the marks.
    /// </summary>
    /// <param name="plaintext">The document text to seal.</param>
    /// <param name="pageCount">Page count written on the request. Default 8.</param>
    /// <param name="thickness">Sheet thickness in millimetres. Default 0.1.</param>
    /// <param name="days">Optional proof lifetime. Null omits the field so the server default applies.</param>
    /// <param name="owner">Existing owner keys, or null to create a new pair.</param>
    /// <returns>The seal sample, including the link key and request JSON.</returns>
    /// <exception cref="InvalidOperationException">Thrown when the server's link-envelope check rejects the envelope.</exception>
    /// <remarks>
    /// Side effects: may allocate a new <see cref="Material"/> when <paramref name="owner"/> is null.
    /// </remarks>
    public static SealedSample SealOf(string plaintext, int pageCount = 8, decimal thickness = 0.1m, int? days = null, Material? owner = null)
    {
        var material = owner ?? Create();
        var linkKey = RandomNumberGenerator.GetBytes(32);
        var (iv, cipher) = Aes(linkKey, Encoding.UTF8.GetBytes(plaintext));
        var envelope = WriteLink(BytesCodec.Base64Url(cipher), BytesCodec.Base64Url(iv));
        if (!CipherEnvelope.TryLink(envelope, out var canonical))
        {
            throw new InvalidOperationException("Link envelope was rejected.");
        }

        // The link key is wrapped to the owner. The request never carries the raw key.
        var wrap = WrapKey(linkKey, material);
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(plaintext))).ToLowerInvariant();
        var json = new StringBuilder();
        json.Append("{\"contentHash\":\"").Append(hash).Append('"');
        if (days is int given)
        {
            json.Append(",\"days\":").Append(given.ToString(CultureInfo.InvariantCulture));
        }

        json.Append(",\"envelope\":").Append(canonical);
        json.Append(",\"linkWrap\":").Append(wrap);
        json.Append(",\"pageCount\":").Append(pageCount.ToString(CultureInfo.InvariantCulture));
        json.Append(",\"thicknessMm\":").Append(thickness.ToString(CultureInfo.InvariantCulture));
        json.Append('}');
        return new SealedSample
        {
            Plaintext = plaintext,
            RequestJson = json.ToString(),
            Envelope = canonical,
            LinkKey = linkKey,
            ContentHash = hash,
            Owner = material,
            PageCount = pageCount,
            Thickness = thickness
        };
    }

    /// <summary>
    /// A seal body with no particular plaintext. Days are omitted when null so the server default applies.
    /// </summary>
    /// <param name="days">Optional proof lifetime in days.</param>
    /// <returns>The seal request JSON.</returns>
    public static string AnonymousSeal(int? days = null)
    {
        return SealOf("anonymous-seal", days: days).RequestJson;
    }

    /// <summary>
    /// A mark body encrypted under the share link's key, which is how a reader sends a note the owner can open.
    /// </summary>
    /// <param name="markJson">The plaintext mark JSON.</param>
    /// <param name="linkKey">The 32-byte link key from the seal.</param>
    /// <returns>JSON with an <c>envelope</c> field holding the encrypted mark.</returns>
    public static string MarkEnvelope(string markJson, byte[] linkKey)
    {
        var (iv, cipher) = Aes(linkKey, Encoding.UTF8.GetBytes(markJson));
        var link = WriteLink(BytesCodec.Base64Url(cipher), BytesCodec.Base64Url(iv));
        return "{\"envelope\":" + link + "}";
    }

    /// <summary>
    /// Recover the link key from the wrap stored for the owner.
    /// </summary>
    /// <param name="wrapJson">One wrap object as JSON.</param>
    /// <param name="owner">The traveler whose encryption key opens the wrap.</param>
    /// <returns>The 32-byte link key.</returns>
    public static byte[] UnwrapLink(string wrapJson, Material owner)
    {
        using var document = JsonDocument.Parse(wrapJson);
        return Unwrap(document.RootElement, owner);
    }

    /// <summary>
    /// Decrypt a sealed-link envelope with the key that was carried in the URL fragment.
    /// </summary>
    /// <param name="envelopeJson">The link envelope JSON.</param>
    /// <param name="linkKey">The 32-byte link key.</param>
    /// <returns>The UTF-8 plaintext.</returns>
    public static string OpenLink(string envelopeJson, byte[] linkKey)
    {
        using var document = JsonDocument.Parse(envelopeJson);
        var root = document.RootElement;
        var iv = BytesOf(root.GetProperty("iv").GetString() ?? "");
        var cipher = BytesOf(root.GetProperty("ciphertext").GetString() ?? "");
        return Encoding.UTF8.GetString(OpenAes(linkKey, iv, cipher));
    }

    /// <summary>
    /// A wrap with random bytes and a real-looking public id, for envelopes that are stored and never opened.
    /// </summary>
    /// <returns>One wrap object as JSON.</returns>
    private static string OpaqueWrap()
    {
        var id = PublicId.Crockford(RandomNumberGenerator.GetBytes(10));
        return WriteWrap(BytesCodec.Base64Url(RandomCipher()), BytesCodec.Base64Url(RandomNumberGenerator.GetBytes(91)), BytesCodec.Base64Url(RandomIv()), id);
    }

    /// <summary>
    /// Wrap a content key to the owner with ECDH and HKDF, the same labels the browser uses.
    /// </summary>
    /// <param name="contentKey">The 32-byte key to wrap.</param>
    /// <param name="owner">The traveler who should be able to open the wrap.</param>
    /// <returns>One wrap object as JSON.</returns>
    /// <remarks>
    /// Side effects: creates and disposes an ephemeral P-256 key.
    /// </remarks>
    private static string WrapKey(byte[] contentKey, Material owner)
    {
        using var ephemeral = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var shared = ephemeral.DeriveRawSecretAgreement(owner.Enc.PublicKey);
        var wrapping = HKDF.DeriveKey(HashAlgorithmName.SHA256, shared, 32, WrapSalt, WrapInfo);
        var (iv, cipher) = Aes(wrapping, contentKey);
        var epk = ephemeral.PublicKey.ExportSubjectPublicKeyInfo();
        return WriteWrap(BytesCodec.Base64Url(cipher), BytesCodec.Base64Url(epk), BytesCodec.Base64Url(iv), owner.PublicId);
    }

    /// <summary>
    /// Open one wrap with the owner's encryption key.
    /// </summary>
    /// <param name="wrap">The wrap object from a parsed envelope.</param>
    /// <param name="owner">The traveler whose encryption key opens the wrap.</param>
    /// <returns>The unwrapped content or link key.</returns>
    /// <remarks>
    /// Side effects: imports the ephemeral public key into a temporary ECDH handle.
    /// </remarks>
    private static byte[] Unwrap(JsonElement wrap, Material owner)
    {
        var epk = BytesOf(wrap.GetProperty("epk").GetString() ?? "");
        using var ephemeral = ECDiffieHellman.Create();
        ephemeral.ImportSubjectPublicKeyInfo(epk, out _);
        var shared = owner.Enc.DeriveRawSecretAgreement(ephemeral.PublicKey);
        var wrapping = HKDF.DeriveKey(HashAlgorithmName.SHA256, shared, 32, WrapSalt, WrapInfo);
        var iv = BytesOf(wrap.GetProperty("iv").GetString() ?? "");
        var cipher = BytesOf(wrap.GetProperty("ciphertext").GetString() ?? "");
        return OpenAes(wrapping, iv, cipher);
    }

    /// <summary>
    /// AES-GCM encrypt. The returned bytes are ciphertext followed by the 16-byte tag, which is how the envelopes store them.
    /// </summary>
    /// <param name="key">The AES key.</param>
    /// <param name="plaintext">The bytes to encrypt.</param>
    /// <returns>A fresh 12-byte IV and the packed ciphertext-plus-tag.</returns>
    private static (byte[] Iv, byte[] Packed) Aes(byte[] key, byte[] plaintext)
    {
        var iv = RandomNumberGenerator.GetBytes(12);
        var cipher = new byte[plaintext.Length];
        var tag = new byte[16];
        using var aes = new AesGcm(key, 16);
        aes.Encrypt(iv, plaintext, cipher, tag);
        var packed = new byte[cipher.Length + tag.Length];
        cipher.CopyTo(packed, 0);
        tag.CopyTo(packed, cipher.Length);
        return (iv, packed);
    }

    /// <summary>
    /// AES-GCM decrypt. The last 16 bytes of <paramref name="packed"/> are the tag.
    /// </summary>
    /// <param name="key">The AES key.</param>
    /// <param name="iv">The 12-byte nonce.</param>
    /// <param name="packed">Ciphertext followed by the 16-byte tag.</param>
    /// <returns>The plaintext bytes.</returns>
    private static byte[] OpenAes(byte[] key, byte[] iv, byte[] packed)
    {
        var cipher = packed.AsSpan(0, packed.Length - 16);
        var tag = packed.AsSpan(packed.Length - 16);
        var plain = new byte[cipher.Length];
        using var aes = new AesGcm(key, 16);
        aes.Decrypt(iv, cipher, tag, plain);
        return plain;
    }

    /// <summary>
    /// Draft envelope JSON in the order the server's canonical writer expects.
    /// </summary>
    /// <param name="ciphertext">Base64url packed ciphertext.</param>
    /// <param name="iv">Base64url nonce.</param>
    /// <param name="wraps">Wrap objects already serialized as JSON.</param>
    /// <returns>Draft envelope JSON.</returns>
    private static string WriteDraft(string ciphertext, string iv, IReadOnlyList<string> wraps)
    {
        var sb = new StringBuilder();
        sb.Append("{\"ciphertext\":\"").Append(ciphertext).Append("\",\"iv\":\"").Append(iv).Append("\",\"v\":1,\"wraps\":[");
        for (var i = 0; i < wraps.Count; i++)
        {
            if (i > 0)
            {
                sb.Append(',');
            }

            sb.Append(wraps[i]);
        }

        sb.Append("]}");
        return sb.ToString();
    }

    /// <summary>
    /// Link envelope JSON with no wraps. The link key is not in this object.
    /// </summary>
    /// <param name="ciphertext">Base64url packed ciphertext.</param>
    /// <param name="iv">Base64url nonce.</param>
    /// <returns>Link envelope JSON.</returns>
    private static string WriteLink(string ciphertext, string iv)
    {
        return "{\"ciphertext\":\"" + ciphertext + "\",\"iv\":\"" + iv + "\",\"v\":1}";
    }

    /// <summary>
    /// One wrap object. The public id is bare, which is the form the server stores.
    /// </summary>
    /// <param name="ciphertext">Base64url packed wrap ciphertext.</param>
    /// <param name="epk">Base64url ephemeral public key.</param>
    /// <param name="iv">Base64url nonce.</param>
    /// <param name="publicId">Bare public id of the wrap recipient.</param>
    /// <returns>Wrap JSON.</returns>
    private static string WriteWrap(string ciphertext, string epk, string iv, string publicId)
    {
        return "{\"ciphertext\":\"" + ciphertext + "\",\"epk\":\"" + epk + "\",\"iv\":\"" + iv + "\",\"publicId\":\"" + publicId + "\"}";
    }

    /// <summary>
    /// A 12-byte AES-GCM nonce.
    /// </summary>
    /// <returns>12 random bytes.</returns>
    private static byte[] RandomIv()
    {
        return RandomNumberGenerator.GetBytes(12);
    }

    /// <summary>
    /// 32 random bytes used as stand-in ciphertext when the test never decrypts.
    /// </summary>
    /// <returns>32 random bytes.</returns>
    private static byte[] RandomCipher()
    {
        return RandomNumberGenerator.GetBytes(32);
    }

    /// <summary>
    /// Decode unpadded base64url. Tests only call this on strings they just encoded.
    /// </summary>
    /// <param name="base64Url">Unpadded base64url text.</param>
    /// <returns>The decoded bytes.</returns>
    private static byte[] BytesOf(string base64Url)
    {
        var padded = base64Url.Replace('-', '+').Replace('_', '/');
        padded += (padded.Length % 4) switch
        {
            2 => "==",
            3 => "=",
            _ => ""
        };
        return Convert.FromBase64String(padded);
    }
}
