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
    private static readonly byte[] WrapSalt = Encoding.UTF8.GetBytes("quoin-wrap-salt-v1");
    private static readonly byte[] WrapInfo = Encoding.UTF8.GetBytes("quoin-scroll-key-v1");

    /// <summary>
    /// One traveler's encryption and signing keys, plus the public id derived from the encryption SPKI.
    /// </summary>
    internal sealed class Material : IDisposable
    {
        public Material(ECDiffieHellman enc, ECDsa sign, byte[] encSpki, byte[] signSpki, string publicId)
        {
            Enc = enc;
            Sign = sign;
            EncSpki = encSpki;
            SignSpki = signSpki;
            PublicId = publicId;
        }

        public ECDiffieHellman Enc { get; }

        public ECDsa Sign { get; }

        public byte[] EncSpki { get; }

        public byte[] SignSpki { get; }

        public string PublicId { get; }

        /// <summary>
        /// The identity body the register route accepts: both public keys as base64url.
        /// </summary>
        public string RegisterJson()
        {
            return "{\"encPublicKey\":\"" + BytesCodec.Base64Url(EncSpki) + "\",\"signPublicKey\":\"" + BytesCodec.Base64Url(SignSpki) + "\"}";
        }

        public void Dispose()
        {
            Enc.Dispose();
            Sign.Dispose();
        }
    }

    internal sealed class Protected
    {
        public required Material Owner { get; init; }

        public required string Plaintext { get; init; }

        public required string Envelope { get; init; }
    }

    internal sealed class SealedSample
    {
        public required string Plaintext { get; init; }

        public required string RequestJson { get; init; }

        public required string Envelope { get; init; }

        public required byte[] LinkKey { get; init; }

        public required string ContentHash { get; init; }

        public required Material Owner { get; init; }

        public required int PageCount { get; init; }

        public required decimal Thickness { get; init; }
    }

    /// <summary>
    /// A fresh P-256 encryption key and signing key. The public id follows the encryption SPKI, matching the browser.
    /// </summary>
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
    public static string OpaqueDraft()
    {
        return CipherEnvelope.TryDraft(WriteDraft(BytesCodec.Base64Url(RandomCipher()), BytesCodec.Base64Url(RandomIv()), [OpaqueWrap()]), out var canonical)
            ? canonical
            : throw new InvalidOperationException("Opaque draft was rejected.");
    }

    /// <summary>
    /// Encrypt plaintext to one owner the way the browser seals a draft, and keep the keys so a test can open it.
    /// </summary>
    public static Protected Protect(string plaintext, Material? owner = null)
    {
        var material = owner ?? Create();
        var contentKey = RandomNumberGenerator.GetBytes(32);
        var (iv, cipher) = Aes(contentKey, Encoding.UTF8.GetBytes(plaintext));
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
    public static string AnonymousSeal(int? days = null)
    {
        return SealOf("anonymous-seal", days: days).RequestJson;
    }

    /// <summary>
    /// A mark body encrypted under the share link's key, which is how a reader sends a note the owner can open.
    /// </summary>
    public static string MarkEnvelope(string markJson, byte[] linkKey)
    {
        var (iv, cipher) = Aes(linkKey, Encoding.UTF8.GetBytes(markJson));
        var link = WriteLink(BytesCodec.Base64Url(cipher), BytesCodec.Base64Url(iv));
        return "{\"envelope\":" + link + "}";
    }

    /// <summary>
    /// Recover the link key from the wrap stored for the owner.
    /// </summary>
    public static byte[] UnwrapLink(string wrapJson, Material owner)
    {
        using var document = JsonDocument.Parse(wrapJson);
        return Unwrap(document.RootElement, owner);
    }

    /// <summary>
    /// Decrypt a sealed-link envelope with the key that was carried in the URL fragment.
    /// </summary>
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
    private static string OpaqueWrap()
    {
        var id = PublicId.Crockford(RandomNumberGenerator.GetBytes(10));
        return WriteWrap(BytesCodec.Base64Url(RandomCipher()), BytesCodec.Base64Url(RandomNumberGenerator.GetBytes(91)), BytesCodec.Base64Url(RandomIv()), id);
    }

    /// <summary>
    /// Wrap a content key to the owner with ECDH and HKDF, the same labels the browser uses.
    /// </summary>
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
    private static string WriteLink(string ciphertext, string iv)
    {
        return "{\"ciphertext\":\"" + ciphertext + "\",\"iv\":\"" + iv + "\",\"v\":1}";
    }

    /// <summary>
    /// One wrap object. The public id is bare, which is the form the server stores.
    /// </summary>
    private static string WriteWrap(string ciphertext, string epk, string iv, string publicId)
    {
        return "{\"ciphertext\":\"" + ciphertext + "\",\"epk\":\"" + epk + "\",\"iv\":\"" + iv + "\",\"publicId\":\"" + publicId + "\"}";
    }

    /// <summary>
    /// A 12-byte AES-GCM nonce.
    /// </summary>
    private static byte[] RandomIv()
    {
        return RandomNumberGenerator.GetBytes(12);
    }

    /// <summary>
    /// 32 random bytes used as stand-in ciphertext when the test never decrypts.
    /// </summary>
    private static byte[] RandomCipher()
    {
        return RandomNumberGenerator.GetBytes(32);
    }

    /// <summary>
    /// Decode unpadded base64url. Tests only call this on strings they just encoded.
    /// </summary>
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
