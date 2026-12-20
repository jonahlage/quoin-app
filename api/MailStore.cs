using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Quoin;

/// <summary>
/// What the holder may change on a letter. Read keeps the envelope and forbids
/// sections. Append adds sections while the original envelope and content hash
/// stay put, and Edit allows a new envelope when the holder signs the new content hash.
/// </summary>
public enum PermissionMode
{
    /// <summary>The holder may read the letter and may not change the envelope or add sections.</summary>
    Read,
    /// <summary>The holder may add signed sections. The original envelope and content hash stay put.</summary>
    Append,
    /// <summary>The holder may replace the envelope when they sign the new content hash.</summary>
    Edit
}

/// <summary>
/// One signed section on a letter. The author id and section hash are what the
/// signature covers, and ciphertext is the wrapped body, which may be empty.
/// </summary>
/// <param name="AuthorPublicId">The traveler who signed the section.</param>
/// <param name="SectionHash">64 lowercase hex characters covered by the signature.</param>
/// <param name="Signature">The author's signature over the author id and section hash.</param>
/// <param name="Ciphertext">The wrapped section body. May be empty.</param>
public sealed record LetterSection(string AuthorPublicId, string SectionHash, byte[] Signature, string Ciphertext = "");

/// <summary>
/// A stored letter: who owns it, who holds it, the permission its owner signed, and
/// the envelopes and sections kept with it. In-flight means the current holder
/// has not received it yet. The peer is the other traveler the owner may hand it to.
/// </summary>
/// <param name="Id">The letter id.</param>
/// <param name="OwnerPublicId">The traveler who created the letter.</param>
/// <param name="HolderPublicId">The traveler who currently holds it.</param>
/// <param name="Mode">The permission the owner signed.</param>
/// <param name="ContentHash">The hash the permission signature covers.</param>
/// <param name="PermissionSignature">The owner's signature over the mode and content hash.</param>
/// <param name="OriginalEnvelope">The envelope stored when the letter was created.</param>
/// <param name="Envelope">The current envelope.</param>
/// <param name="Sections">Signed sections, in stored order.</param>
/// <param name="InFlight">True until the current holder receives the letter.</param>
/// <param name="UpdatedAt">When the letter last changed.</param>
/// <param name="PeerPublicId">The other traveler the owner may hand the letter to.</param>
public sealed record LetterRow(
    string Id,
    string OwnerPublicId,
    string HolderPublicId,
    PermissionMode Mode,
    string ContentHash,
    byte[] PermissionSignature,
    string OriginalEnvelope,
    string Envelope,
    IReadOnlyList<LetterSection> Sections,
    bool InFlight,
    string UpdatedAt,
    string PeerPublicId);

/// <summary>
/// Result of a letter write. Ok means the row was saved. Bad means a hash,
/// envelope, signature, holder id, or section failed a check, Forbidden means
/// the caller or the permission does not allow it, and Missing means no letter has that id.
/// </summary>
public enum MailWrite
{
    /// <summary>The row was saved.</summary>
    Ok,
    /// <summary>A hash, envelope, signature, holder id, or section failed a check.</summary>
    Bad,
    /// <summary>The caller or the permission does not allow the write.</summary>
    Forbidden,
    /// <summary>No letter has that id.</summary>
    Missing
}

/// <summary>
/// SQLite store for the friends list, the key backup, and letters passed
/// between travelers. Letter checks ask <see cref="IdentityStore"/> for public
/// ids and signing keys.
/// </summary>
public sealed class MailStore
{
    private readonly string _connectionString;
    private readonly IdentityStore _identities;

    /// <summary>
    /// Opens or creates the database at <paramref name="databasePath"/> and ensures
    /// the mail tables. <paramref name="identities"/> supplies public ids and
    /// signing keys when letters are checked.
    /// </summary>
    /// <param name="databasePath">Where the SQLite file lives. Other stores share this path.</param>
    /// <param name="identities">The identity store used to resolve public ids and signing keys.</param>
    public MailStore(string databasePath, IdentityStore identities)
    {
        _identities = identities;
        var builder = new SqliteConnectionStringBuilder
        {
            DataSource = Path.GetFullPath(databasePath),
            Mode = SqliteOpenMode.ReadWriteCreate,
            ForeignKeys = true
        };
        _connectionString = builder.ToString();
        Ensure();
    }

    /// <summary>
    /// Upserts an opaque ciphertext for this owner. The table name friends writes
    /// the friends list, and any other name writes the key backup.
    /// </summary>
    /// <param name="table">friends for the friend list, anything else for the key backup.</param>
    /// <param name="ownerKeyHash">The desk hash that owns the blob.</param>
    /// <param name="ciphertext">The opaque bytes. The server does not decrypt them.</param>
    public void PutBlob(string table, string ownerKeyHash, byte[] ciphertext)
    {
        var now = Now();
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = table switch
        {
            "friends" => """
                INSERT INTO friends (owner_key_hash, ciphertext, updated_at)
                VALUES ($owner, $body, $now)
                ON CONFLICT(owner_key_hash) DO UPDATE SET ciphertext = $body, updated_at = $now;
                """,
            _ => """
                INSERT INTO key_backups (owner_key_hash, ciphertext, updated_at)
                VALUES ($owner, $body, $now)
                ON CONFLICT(owner_key_hash) DO UPDATE SET ciphertext = $body, updated_at = $now;
                """
        };
        command.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
        command.Parameters.Add("$body", SqliteType.Blob).Value = ciphertext;
        command.Parameters.Add("$now", SqliteType.Text).Value = now;
        command.ExecuteNonQuery();
    }

    /// <summary>
    /// Reads the ciphertext stored for this owner. The table name friends reads
    /// the friends list, and any other name reads the key backup. Returns null
    /// when that owner has no row.
    /// </summary>
    /// <param name="table">friends for the friend list, anything else for the key backup.</param>
    /// <param name="ownerKeyHash">The desk hash that owns the blob.</param>
    /// <returns>The stored bytes, or null when this owner has no row.</returns>
    public byte[]? GetBlob(string table, string ownerKeyHash)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = table == "friends"
            ? "SELECT ciphertext FROM friends WHERE owner_key_hash = $owner;"
            : "SELECT ciphertext FROM key_backups WHERE owner_key_hash = $owner;";
        command.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
        var value = command.ExecuteScalar();
        return value is byte[] bytes ? bytes : null;
    }

    /// <summary>
    /// Creates a letter from the caller to another traveler and returns its id.
    /// Both public ids must exist and differ, the content hash must be 64 lowercase
    /// hex characters, the envelope must be non-empty and within 200000 characters,
    /// and the signature must be 64 to 96 bytes and verify over the permission and hash.
    /// The recipient starts as holder and peer,
    /// with the letter in flight.
    /// </summary>
    /// <param name="callerPublicId">The sender's public id.</param>
    /// <param name="toPublicId">The recipient's public id.</param>
    /// <param name="mode">The permission the sender signed.</param>
    /// <param name="contentHash">The hash the permission signature covers.</param>
    /// <param name="signature">The sender's signature over the mode and hash.</param>
    /// <param name="envelope">The cipher envelope. The server does not decrypt it.</param>
    /// <returns>Ok and the new id, or Bad with a null id.</returns>
    public (MailWrite Status, string? Id) CreateLetter(
        string callerPublicId,
        string toPublicId,
        PermissionMode mode,
        string contentHash,
        byte[] signature,
        string envelope)
    {
        if (!IsHash(contentHash) || envelope.Length is 0 or > 200_000 || signature.Length is < 64 or > 96)
        {
            return (MailWrite.Bad, null);
        }

        var owner = _identities.FindByPublicId(callerPublicId);
        var recipient = _identities.FindByPublicId(toPublicId);
        if (owner is null || recipient is null || owner.PublicId == recipient.PublicId)
        {
            return (MailWrite.Bad, null);
        }

        // The signature covers the mode name, a newline, and the content hash. A swapped envelope cannot reuse it.
        if (!Verify(owner.SignPublicKey, PermissionBytes(mode, contentHash), signature))
        {
            return (MailWrite.Bad, null);
        }

        var now = Now();
        var id = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO letters (
                id, owner_public_id, holder_public_id, permission, content_hash,
                permission_signature, original_envelope, envelope, sections_json, in_flight, updated_at,
                peer_public_id)
            VALUES ($id, $owner, $holder, $mode, $hash, $sig, $original, $envelope, '[]', 1, $now, $peer);
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        command.Parameters.Add("$owner", SqliteType.Text).Value = owner.PublicId;
        command.Parameters.Add("$holder", SqliteType.Text).Value = recipient.PublicId;
        command.Parameters.Add("$peer", SqliteType.Text).Value = recipient.PublicId;
        command.Parameters.Add("$mode", SqliteType.Text).Value = ModeName(mode);
        command.Parameters.Add("$hash", SqliteType.Text).Value = contentHash;
        command.Parameters.Add("$sig", SqliteType.Blob).Value = signature;
        command.Parameters.Add("$original", SqliteType.Text).Value = envelope;
        command.Parameters.Add("$envelope", SqliteType.Text).Value = envelope;
        command.Parameters.Add("$now", SqliteType.Text).Value = now;
        command.ExecuteNonQuery();
        return (MailWrite.Ok, id);
    }

    /// <summary>
    /// Points the letter back at its owner and marks it in flight. Returns Missing
    /// when the id is unknown. No caller is checked; the method only needs the id.
    /// </summary>
    /// <param name="id">The letter id.</param>
    /// <returns>Ok after the holder is the owner, or Missing when the id is unknown.</returns>
    public MailWrite ReturnToOwner(string id)
    {
        var row = Find(id);
        if (row is null)
        {
            return MailWrite.Missing;
        }

        Save(row with { HolderPublicId = row.OwnerPublicId, InFlight = true, UpdatedAt = Now() });
        return MailWrite.Ok;
    }

    /// <summary>
    /// Updates a letter the caller currently holds. The mode cannot change, the
    /// holder may move only from the owner to its peer or back to the owner, and
    /// a move or an existing in-flight flag leaves the letter in flight. Read
    /// requires an unchanged envelope and an empty section list, append only adds
    /// sections signed by the caller, and an envelope change under edit needs the
    /// holder's signature over the new hash.
    /// </summary>
    /// <param name="callerPublicId">The traveler who currently holds the letter.</param>
    /// <param name="id">The letter id.</param>
    /// <param name="nextHolder">A new holder, or null to leave the holder unchanged.</param>
    /// <param name="envelope">A new envelope, or null to leave it unchanged.</param>
    /// <param name="sections">A new section list, or null to leave it unchanged.</param>
    /// <param name="contentHash">A new content hash, or null to leave it unchanged.</param>
    /// <param name="editorSignature">The holder's signature over a new hash, required when edit changes the envelope.</param>
    /// <param name="requestedMode">A permission the client named. It must match the stored mode when present.</param>
    /// <returns>Ok, Bad, Forbidden, or Missing.</returns>
    public MailWrite UpdateLetter(
        string callerPublicId,
        string id,
        string? nextHolder,
        string? envelope,
        IReadOnlyList<LetterSection>? sections,
        string? contentHash,
        byte[]? editorSignature,
        PermissionMode? requestedMode)
    {
        var row = Find(id);
        if (row is null)
        {
            return MailWrite.Missing;
        }

        if (row.HolderPublicId != callerPublicId)
        {
            return MailWrite.Forbidden;
        }

        var isOwner = callerPublicId == row.OwnerPublicId;
        if (requestedMode is not null && requestedMode != row.Mode)
        {
            return MailWrite.Forbidden;
        }

        var nextEnvelope = envelope ?? row.Envelope;
        var nextSections = sections ?? row.Sections;
        var nextHash = contentHash ?? row.ContentHash;
        string? bareHolder = null;
        if (nextHolder is not null)
        {
            if (!PublicId.TryBare(nextHolder, out var parsedHolder))
            {
                return MailWrite.Bad;
            }

            var resolved = _identities.FindByPublicId(parsedHolder);
            bareHolder = resolved?.PublicId ?? parsedHolder;
        }

        if (bareHolder is not null && bareHolder != row.HolderPublicId)
        {
            // The owner may hand the letter to the peer. Anyone else may only send it back to the owner.
            var allowed = isOwner
                ? row.PeerPublicId.Length > 0 && bareHolder == row.PeerPublicId
                : bareHolder == row.OwnerPublicId;
            if (!allowed)
            {
                return MailWrite.Forbidden;
            }
        }

        if (row.Mode == PermissionMode.Read && (nextEnvelope != row.Envelope || nextSections.Count > 0))
        {
            return MailWrite.Forbidden;
        }

        if (row.Mode == PermissionMode.Append)
        {
            if (nextEnvelope != row.OriginalEnvelope || nextHash != row.ContentHash)
            {
                return MailWrite.Forbidden;
            }

            if (nextSections.Count < row.Sections.Count)
            {
                return MailWrite.Forbidden;
            }

            for (var i = 0; i < row.Sections.Count; i++)
            {
                if (!SameSection(row.Sections[i], nextSections[i]))
                {
                    return MailWrite.Forbidden;
                }
            }

            for (var i = row.Sections.Count; i < nextSections.Count; i++)
            {
                if (!PublicId.TryBare(nextSections[i].AuthorPublicId, out var author) || author != callerPublicId)
                {
                    return MailWrite.Forbidden;
                }

                if (!ValidSection(nextSections[i]))
                {
                    return MailWrite.Bad;
                }
            }
        }

        if (row.Mode == PermissionMode.Edit && nextEnvelope != row.Envelope)
        {
            if (!IsHash(nextHash) || editorSignature is null
                || !VerifyHolder(callerPublicId, Encoding.UTF8.GetBytes(nextHash), editorSignature))
            {
                return MailWrite.Bad;
            }
        }

        var holder = bareHolder ?? row.HolderPublicId;
        var flying = holder != row.HolderPublicId;
        Save(row with
        {
            HolderPublicId = holder,
            Envelope = nextEnvelope,
            ContentHash = nextHash,
            Sections = nextSections,
            InFlight = flying || row.InFlight,
            UpdatedAt = Now()
        });
        return MailWrite.Ok;
    }

    /// <summary>
    /// Clears in-flight once the current holder takes the letter. Returns Forbidden
    /// for anyone else and Missing when the id is unknown.
    /// </summary>
    /// <param name="callerPublicId">The traveler claiming the letter.</param>
    /// <param name="id">The letter id.</param>
    /// <returns>Ok, Forbidden, or Missing.</returns>
    public MailWrite Receive(string callerPublicId, string id)
    {
        var row = Find(id);
        if (row is null)
        {
            return MailWrite.Missing;
        }

        if (row.HolderPublicId != callerPublicId)
        {
            return MailWrite.Forbidden;
        }

        Save(row with { InFlight = false, UpdatedAt = Now() });
        return MailWrite.Ok;
    }

    /// <summary>
    /// Lets the owner replace both stored envelopes and every section ciphertext.
    /// The envelope must be non-empty and within 200000 characters, each section
    /// body must stay within that cap, and the section count must match.
    /// Signatures, hashes, and the holder stay as they were.
    /// </summary>
    /// <param name="callerPublicId">Must be the letter owner.</param>
    /// <param name="id">The letter id.</param>
    /// <param name="envelope">The replacement envelope, written to both original and current columns.</param>
    /// <param name="sectionCiphertexts">One replacement ciphertext per existing section, in order.</param>
    /// <returns>Ok, Bad, Forbidden, or Missing.</returns>
    public MailWrite Rekey(string callerPublicId, string id, string envelope, IReadOnlyList<string> sectionCiphertexts)
    {
        var row = Find(id);
        if (row is null)
        {
            return MailWrite.Missing;
        }

        if (row.OwnerPublicId != callerPublicId)
        {
            return MailWrite.Forbidden;
        }

        if (envelope.Length is 0 or > 200_000 || sectionCiphertexts.Count != row.Sections.Count)
        {
            return MailWrite.Bad;
        }

        var sections = new List<LetterSection>(row.Sections.Count);
        for (var i = 0; i < row.Sections.Count; i++)
        {
            if (sectionCiphertexts[i].Length > 200_000)
            {
                return MailWrite.Bad;
            }

            sections.Add(row.Sections[i] with { Ciphertext = sectionCiphertexts[i] });
        }

        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            UPDATE letters SET
                original_envelope = $envelope,
                envelope = $envelope,
                sections_json = $sections,
                updated_at = $now
            WHERE id = $id;
            """;
        command.Parameters.Add("$envelope", SqliteType.Text).Value = envelope;
        command.Parameters.Add("$sections", SqliteType.Text).Value = SectionsJson(sections);
        command.Parameters.Add("$now", SqliteType.Text).Value = Now();
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        command.ExecuteNonQuery();
        return MailWrite.Ok;
    }

    /// <summary>
    /// Letters whose owner or current holder is <paramref name="publicId"/>,
    /// oldest update first.
    /// </summary>
    /// <param name="publicId">The traveler's bare public id.</param>
    /// <returns>Letters that traveler owns or currently holds.</returns>
    public IReadOnlyList<LetterRow> ForPublicId(string publicId)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT id, owner_public_id, holder_public_id, permission, content_hash,
                   permission_signature, original_envelope, envelope, sections_json, in_flight, updated_at,
                   peer_public_id
            FROM letters
            WHERE owner_public_id = $id OR holder_public_id = $id
            ORDER BY updated_at;
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = publicId;
        using var reader = command.ExecuteReader();
        var rows = new List<LetterRow>();
        while (reader.Read())
        {
            rows.Add(ReadRow(reader));
        }

        return rows;
    }

    /// <summary>
    /// The bytes a permission signature covers: the mode name, a newline, and the content hash.
    /// </summary>
    /// <param name="mode">The permission being signed.</param>
    /// <param name="contentHash">The content hash being signed.</param>
    /// <returns>UTF-8 bytes of mode, newline, and hash.</returns>
    public static byte[] PermissionBytes(PermissionMode mode, string contentHash)
    {
        return Encoding.UTF8.GetBytes(ModeName(mode) + "\n" + contentHash);
    }

    /// <summary>
    /// The bytes a section signature covers: the author's public id, a newline, and the section hash.
    /// </summary>
    /// <param name="authorPublicId">The author's public id, as stored on the section.</param>
    /// <param name="sectionHash">The section hash.</param>
    /// <returns>UTF-8 bytes of author id, newline, and hash.</returns>
    public static byte[] SectionBytes(string authorPublicId, string sectionHash)
    {
        return Encoding.UTF8.GetBytes(authorPublicId + "\n" + sectionHash);
    }

    /// <summary>
    /// The permission name stored on a letter and covered by <see cref="PermissionBytes"/>.
    /// Read, append, and edit are the three names, and any other value is returned as edit.
    /// </summary>
    /// <param name="mode">The permission.</param>
    /// <returns>read, append, or edit.</returns>
    public static string ModeName(PermissionMode mode)
    {
        return mode switch
        {
            PermissionMode.Read => "read",
            PermissionMode.Append => "append",
            _ => "edit"
        };
    }

    /// <summary>
    /// Parses a permission name into <paramref name="mode"/>. Accepts read, append,
    /// and edit. Any other text returns false and sets the mode to <see cref="PermissionMode.Read"/>.
    /// </summary>
    /// <param name="value">The permission text, which may be null.</param>
    /// <param name="mode">The parsed mode, or Read when the text is not one of the three names.</param>
    /// <returns>True when the text is read, append, or edit.</returns>
    public static bool TryMode(string? value, out PermissionMode mode)
    {
        mode = value switch
        {
            "read" => PermissionMode.Read,
            "append" => PermissionMode.Append,
            "edit" => PermissionMode.Edit,
            _ => PermissionMode.Read
        };
        return value is "read" or "append" or "edit";
    }

    /// <summary>
    /// True when the section hash is 64 lowercase hex characters, the author id
    /// parses, and that author's signing key verifies <see cref="SectionBytes"/>.
    /// </summary>
    /// <param name="section">The new section to check.</param>
    /// <returns>True when the signature matches the author's stored key.</returns>
    private bool ValidSection(LetterSection section)
    {
        if (!IsHash(section.SectionHash) || !PublicId.TryBare(section.AuthorPublicId, out _))
        {
            return false;
        }

        var sign = _identities.SigningKey(section.AuthorPublicId);
        return sign is not null && Verify(sign, SectionBytes(section.AuthorPublicId, section.SectionHash), section.Signature);
    }

    /// <summary>
    /// True when <paramref name="publicId"/> has a signing key that verifies
    /// <paramref name="data"/>. A missing key or a signature that does not match
    /// returns false.
    /// </summary>
    /// <param name="publicId">The holder whose key should verify the signature.</param>
    /// <param name="data">The bytes the signature covers.</param>
    /// <param name="signature">The signature bytes.</param>
    /// <returns>True when the stored signing key verifies the data.</returns>
    private bool VerifyHolder(string publicId, byte[] data, byte[] signature)
    {
        var sign = _identities.SigningKey(publicId);
        return sign is not null && Verify(sign, data, signature);
    }

    /// <summary>
    /// True when two sections have the same author, hash, ciphertext, and signature bytes.
    /// </summary>
    /// <param name="left">The stored section.</param>
    /// <param name="right">The section the client sent in the same position.</param>
    /// <returns>True when the four fields match.</returns>
    private static bool SameSection(LetterSection left, LetterSection right)
    {
        return left.AuthorPublicId == right.AuthorPublicId
            && left.SectionHash == right.SectionHash
            && left.Ciphertext == right.Ciphertext
            && left.Signature.AsSpan().SequenceEqual(right.Signature);
    }

    /// <summary>
    /// Checks an ECDSA signature over <paramref name="data"/> with SHA-256, using
    /// the subject public key in <paramref name="spki"/>. A key that fails to
    /// import or a signature that does not match returns false.
    /// </summary>
    /// <param name="spki">The signing public key.</param>
    /// <param name="data">The bytes the signature covers.</param>
    /// <param name="signature">The signature bytes.</param>
    /// <returns>True when the signature verifies.</returns>
    private static bool Verify(byte[] spki, byte[] data, byte[] signature)
    {
        try
        {
            using var ecdsa = ECDsa.Create();
            ecdsa.ImportSubjectPublicKeyInfo(spki, out _);
            return ecdsa.VerifyData(data, signature, HashAlgorithmName.SHA256);
        }
        catch (CryptographicException)
        {
            return false;
        }
    }

    /// <summary>
    /// Loads one letter by id, or returns null when the id is unknown.
    /// </summary>
    /// <param name="id">The letter id.</param>
    /// <returns>The row, or null.</returns>
    private LetterRow? Find(string id)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT id, owner_public_id, holder_public_id, permission, content_hash,
                   permission_signature, original_envelope, envelope, sections_json, in_flight, updated_at,
                   peer_public_id
            FROM letters WHERE id = $id;
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        using var reader = command.ExecuteReader();
        return reader.Read() ? ReadRow(reader) : null;
    }

    /// <summary>
    /// Writes the holder, peer, content hash, current envelope, sections, in-flight
    /// flag, and update time. The original envelope, permission, and permission
    /// signature stay as stored.
    /// </summary>
    /// <param name="row">The letter after the change. Id selects the row.</param>
    private void Save(LetterRow row)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            UPDATE letters SET
                holder_public_id = $holder,
                content_hash = $hash,
                envelope = $envelope,
                sections_json = $sections,
                in_flight = $flight,
                updated_at = $now,
                peer_public_id = $peer
            WHERE id = $id;
            """;
        command.Parameters.Add("$holder", SqliteType.Text).Value = row.HolderPublicId;
        command.Parameters.Add("$peer", SqliteType.Text).Value = row.PeerPublicId;
        command.Parameters.Add("$hash", SqliteType.Text).Value = row.ContentHash;
        command.Parameters.Add("$envelope", SqliteType.Text).Value = row.Envelope;
        command.Parameters.Add("$sections", SqliteType.Text).Value = SectionsJson(row.Sections);
        command.Parameters.Add("$flight", SqliteType.Integer).Value = row.InFlight ? 1 : 0;
        command.Parameters.Add("$now", SqliteType.Text).Value = row.UpdatedAt;
        command.Parameters.Add("$id", SqliteType.Text).Value = row.Id;
        command.ExecuteNonQuery();
    }

    /// <summary>
    /// Maps the current letter reader to a row. Permission text is parsed with
    /// <see cref="TryMode"/>, so an unrecognized name becomes <see cref="PermissionMode.Read"/>.
    /// </summary>
    /// <param name="reader">A reader positioned on a letter row.</param>
    /// <returns>The letter.</returns>
    private static LetterRow ReadRow(SqliteDataReader reader)
    {
        MailStore.TryMode(reader.GetString(3), out var mode);
        return new LetterRow(
            reader.GetString(0),
            reader.GetString(1),
            reader.GetString(2),
            mode,
            reader.GetString(4),
            (byte[])reader.GetValue(5),
            reader.GetString(6),
            reader.GetString(7),
            ParseSections(reader.GetString(8)),
            reader.GetInt64(9) == 1,
            reader.GetString(10),
            reader.GetString(11));
    }

    /// <summary>
    /// Parses a sections JSON array. An entry whose signature is not base64url
    /// of 64 to 96 bytes is skipped. A missing or non-string ciphertext is stored as empty.
    /// </summary>
    /// <param name="json">The stored sections JSON.</param>
    /// <returns>The sections that parsed. A bad signature drops that entry rather than failing the letter.</returns>
    private static List<LetterSection> ParseSections(string json)
    {
        var list = new List<LetterSection>();
        using var document = JsonDocument.Parse(json);
        foreach (var item in document.RootElement.EnumerateArray())
        {
            var author = item.GetProperty("authorPublicId").GetString() ?? "";
            var hash = item.GetProperty("sectionHash").GetString() ?? "";
            if (!BytesCodec.TryBase64UrlRange(item.GetProperty("signature").GetString() ?? "", 64, 96, out var signature))
            {
                continue;
            }
            list.Add(new LetterSection(author, hash, signature, item.TryGetProperty("ciphertext", out var cipher) && cipher.ValueKind == JsonValueKind.String ? cipher.GetString() ?? "" : ""));
        }

        return list;
    }

    /// <summary>
    /// Serializes sections to a JSON array. Text is quoted through DocumentJson,
    /// and signatures are base64url.
    /// </summary>
    /// <param name="sections">The sections to write.</param>
    /// <returns>A JSON array.</returns>
    public static string SectionsJson(IReadOnlyList<LetterSection> sections)
    {
        var sb = new StringBuilder();
        sb.Append('[');
        for (var i = 0; i < sections.Count; i++)
        {
            if (i > 0)
            {
                sb.Append(',');
            }

            sb.Append("{\"authorPublicId\":");
            DocumentJson.AppendQuoted(sb, sections[i].AuthorPublicId);
            sb.Append(",\"sectionHash\":");
            DocumentJson.AppendQuoted(sb, sections[i].SectionHash);
            sb.Append(",\"signature\":");
            DocumentJson.AppendQuoted(sb, BytesCodec.Base64Url(sections[i].Signature));
            sb.Append(",\"ciphertext\":");
            DocumentJson.AppendQuoted(sb, sections[i].Ciphertext);
            sb.Append('}');
        }

        sb.Append(']');
        return sb.ToString();
    }

    /// <summary>
    /// True when <paramref name="value"/> is 64 lowercase hexadecimal characters.
    /// </summary>
    /// <param name="value">The candidate hash.</param>
    /// <returns>True when the text is a SHA-256 hex digest in lowercase.</returns>
    private static bool IsHash(string value)
    {
        if (value.Length != 64)
        {
            return false;
        }

        foreach (var c in value)
        {
            if (c is not (>= '0' and <= '9' or >= 'a' and <= 'f'))
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>
    /// The current UTC time as yyyy-MM-ddTHH:mm:ss.fffZ, the stamp written on
    /// letter and blob updates.
    /// </summary>
    /// <returns>The timestamp text.</returns>
    private static string Now()
    {
        return DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// Creates the friends, key backup, and letters tables when they are missing,
    /// then adds the peer column on a database that predates it.
    /// </summary>
    private void Ensure()
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            CREATE TABLE IF NOT EXISTS friends (
                owner_key_hash TEXT PRIMARY KEY,
                ciphertext BLOB NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS key_backups (
                owner_key_hash TEXT PRIMARY KEY,
                ciphertext BLOB NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS letters (
                id TEXT PRIMARY KEY,
                owner_public_id TEXT NOT NULL,
                holder_public_id TEXT NOT NULL,
                permission TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                permission_signature BLOB NOT NULL,
                original_envelope TEXT NOT NULL,
                envelope TEXT NOT NULL,
                sections_json TEXT NOT NULL,
                in_flight INTEGER NOT NULL,
                updated_at TEXT NOT NULL,
                peer_public_id TEXT NOT NULL DEFAULT ''
            );
            """;
        command.ExecuteNonQuery();
        EnsurePeerColumn(connection);
    }

    /// <summary>
    /// Adds peer_public_id to letters when this database does not have that column yet.
    /// </summary>
    /// <param name="connection">The open connection.</param>
    private static void EnsurePeerColumn(SqliteConnection connection)
    {
        using var info = connection.CreateCommand();
        info.CommandText = "PRAGMA table_info(letters);";
        using var reader = info.ExecuteReader();
        while (reader.Read())
        {
            if (reader.GetString(1) == "peer_public_id")
            {
                return;
            }
        }

        reader.Close();
        using var alter = connection.CreateCommand();
        alter.CommandText = "ALTER TABLE letters ADD COLUMN peer_public_id TEXT NOT NULL DEFAULT '';";
        alter.ExecuteNonQuery();
    }

    /// <summary>
    /// Opens a connection and enables foreign keys for this session.
    /// </summary>
    /// <returns>An open connection the caller must dispose.</returns>
    private SqliteConnection Open()
    {
        var connection = new SqliteConnection(_connectionString);
        connection.Open();
        using var foreignKeys = connection.CreateCommand();
        foreignKeys.CommandText = "PRAGMA foreign_keys = ON;";
        foreignKeys.ExecuteNonQuery();
        return connection;
    }
}
