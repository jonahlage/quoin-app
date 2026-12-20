using System.Globalization;
using System.Security.Cryptography;
using Microsoft.Data.Sqlite;

namespace Quoin;

/// <summary>
/// A traveler's public id and the two public keys stored for them, one for
/// encryption and one for signatures.
/// </summary>
/// <param name="PublicId">The 16-character id derived from the encryption key.</param>
/// <param name="EncPublicKey">The P-256 encryption public key as SPKI.</param>
/// <param name="SignPublicKey">The P-256 signing public key as SPKI.</param>
public sealed record PublicIdentity(string PublicId, byte[] EncPublicKey, byte[] SignPublicKey);

/// <summary>
/// Result of writing a traveler's public keys. Invalid means the owner hash or
/// a key was rejected, including when the encryption and signing keys are identical.
/// Same means the stored keys already match, Created means a row was inserted or
/// rotated, and Conflict means the keys disagree, the public id collides, or replace found no row.
/// </summary>
public enum IdentityWrite
{
    /// <summary>The owner hash or a key failed a shape check, or the two keys were the same bytes.</summary>
    Invalid,
    /// <summary>A row was inserted, or a rotation committed.</summary>
    Created,
    /// <summary>The stored keys already match the ones that were sent.</summary>
    Same,
    /// <summary>The keys disagree, the public id collides, or replace found no row.</summary>
    Conflict
}

/// <summary>
/// SQLite store for a traveler's public keys. Each owner hash has one current
/// identity, and a rotation keeps the old public id as an alias.
/// </summary>
public sealed class IdentityStore
{
    private readonly string _connectionString;

    /// <summary>
    /// Opens or creates the database at <paramref name="databasePath"/>. The path
    /// must stay outside wwwroot. The directory is created with foreign keys
    /// enabled, and the identity tables are ensured before the store is used.
    /// </summary>
    /// <param name="databasePath">Where the SQLite file lives.</param>
    /// <exception cref="InvalidOperationException">Thrown when the resolved path sits under wwwroot.</exception>
    public IdentityStore(string databasePath)
    {
        var fullPath = Path.GetFullPath(databasePath);
        if (fullPath.Contains(
                $"{Path.DirectorySeparatorChar}wwwroot{Path.DirectorySeparatorChar}",
                StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("The database file must stay outside wwwroot.");
        }

        var directory = Path.GetDirectoryName(fullPath);
        if (!string.IsNullOrEmpty(directory))
        {
            Directory.CreateDirectory(directory);
        }

        DatabasePath = fullPath;
        var builder = new SqliteConnectionStringBuilder
        {
            DataSource = fullPath,
            Mode = SqliteOpenMode.ReadWriteCreate,
            ForeignKeys = true
        };
        _connectionString = builder.ToString();
        Ensure();
    }

    /// <summary>Absolute path of the SQLite file this store opened.</summary>
    public string DatabasePath { get; }

    /// <summary>
    /// Inserts encryption and signing keys for an owner who has none yet. The
    /// public id is derived from the encryption key. Returns Invalid when the
    /// owner hash or either key is rejected, Same when those keys are already
    /// stored, and Conflict when they differ or the insert fails.
    /// </summary>
    /// <param name="ownerKeyHash">The desk hash. Must be 64 characters.</param>
    /// <param name="encPublicKey">The encryption SPKI. Must be 91 bytes of P-256.</param>
    /// <param name="signPublicKey">The signing SPKI. Must be 91 bytes of P-256 and must differ from the encryption key.</param>
    /// <returns>The write result. Created is the only result that inserts a row.</returns>
    public IdentityWrite Put(string ownerKeyHash, byte[] encPublicKey, byte[] signPublicKey)
    {
        if (ownerKeyHash.Length != 64 || !IsP256(encPublicKey) || !IsP256(signPublicKey))
        {
            return IdentityWrite.Invalid;
        }

        if (encPublicKey.AsSpan().SequenceEqual(signPublicKey))
        {
            // One key must not serve both wrapping and signing.
            return IdentityWrite.Invalid;
        }

        var publicId = PublicId.FromSpki(encPublicKey);
        var now = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
        using var connection = Open();
        using var transaction = connection.BeginTransaction();

        byte[]? existingEnc = null;
        byte[]? existingSign = null;
        using (var read = connection.CreateCommand())
        {
            read.Transaction = transaction;
            read.CommandText = """
                SELECT enc_public_key, sign_public_key
                FROM identities
                WHERE owner_key_hash = $owner;
                """;
            read.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
            using var reader = read.ExecuteReader();
            if (reader.Read())
            {
                existingEnc = (byte[])reader.GetValue(0);
                existingSign = (byte[])reader.GetValue(1);
            }
        }

        if (existingEnc is not null && existingSign is not null)
        {
            var same = existingEnc.AsSpan().SequenceEqual(encPublicKey)
                && existingSign.AsSpan().SequenceEqual(signPublicKey);
            return same ? IdentityWrite.Same : IdentityWrite.Conflict;
        }

        try
        {
            using var insert = connection.CreateCommand();
            insert.Transaction = transaction;
            insert.CommandText = """
                INSERT INTO identities (
                    id, owner_key_hash, public_id, enc_public_key, sign_public_key, created_at)
                VALUES ($id, $owner, $public, $enc, $sign, $created);
                """;
            insert.Parameters.Add("$id", SqliteType.Text).Value = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
            insert.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
            insert.Parameters.Add("$public", SqliteType.Text).Value = publicId;
            insert.Parameters.Add("$enc", SqliteType.Blob).Value = encPublicKey;
            insert.Parameters.Add("$sign", SqliteType.Blob).Value = signPublicKey;
            insert.Parameters.Add("$created", SqliteType.Text).Value = now;
            insert.ExecuteNonQuery();
            transaction.Commit();
            return IdentityWrite.Created;
        }
        catch (SqliteException)
        {
            // A public-id collision with another traveler is a conflict, not a server error.
            return IdentityWrite.Conflict;
        }
    }

    /// <summary>
    /// Rotates the keys on an existing owner row. The previous public id and keys
    /// are kept as an alias, and letter owner, holder, and peer ids that used the
    /// old id are rewritten when the letters table exists. Returns Invalid for a
    /// rejected owner hash or key, Same when nothing changed, Conflict when the owner is missing
    /// or the write fails, and Created after the rotation commits.
    /// </summary>
    /// <param name="ownerKeyHash">The desk hash. Must be 64 characters.</param>
    /// <param name="encPublicKey">The new encryption SPKI.</param>
    /// <param name="signPublicKey">The new signing SPKI. Must differ from the encryption key.</param>
    /// <returns>The write result. Created means the rotation committed.</returns>
    public IdentityWrite Replace(string ownerKeyHash, byte[] encPublicKey, byte[] signPublicKey)
    {
        if (ownerKeyHash.Length != 64 || !IsP256(encPublicKey) || !IsP256(signPublicKey))
        {
            return IdentityWrite.Invalid;
        }

        if (encPublicKey.AsSpan().SequenceEqual(signPublicKey))
        {
            return IdentityWrite.Invalid;
        }

        var nextId = PublicId.FromSpki(encPublicKey);
        using var connection = Open();
        using var transaction = connection.BeginTransaction();
        string? currentId = null;
        byte[]? currentEnc = null;
        byte[]? currentSign = null;
        using (var read = connection.CreateCommand())
        {
            read.Transaction = transaction;
            read.CommandText = """
                SELECT public_id, enc_public_key, sign_public_key
                FROM identities
                WHERE owner_key_hash = $owner;
                """;
            read.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
            using var reader = read.ExecuteReader();
            if (!reader.Read())
            {
                return IdentityWrite.Conflict;
            }

            currentId = reader.GetString(0);
            currentEnc = (byte[])reader.GetValue(1);
            currentSign = (byte[])reader.GetValue(2);
        }

        if (currentEnc.AsSpan().SequenceEqual(encPublicKey) && currentSign.AsSpan().SequenceEqual(signPublicKey))
        {
            return IdentityWrite.Same;
        }

        try
        {
            using (var alias = connection.CreateCommand())
            {
                alias.Transaction = transaction;
                alias.CommandText = """
                    INSERT OR IGNORE INTO identity_aliases (
                        public_id, owner_key_hash, enc_public_key, sign_public_key)
                    VALUES ($public, $owner, $enc, $sign);
                    """;
                alias.Parameters.Add("$public", SqliteType.Text).Value = currentId;
                alias.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
                alias.Parameters.Add("$enc", SqliteType.Blob).Value = currentEnc;
                alias.Parameters.Add("$sign", SqliteType.Blob).Value = currentSign;
                alias.ExecuteNonQuery();
            }

            using (var update = connection.CreateCommand())
            {
                update.Transaction = transaction;
                update.CommandText = """
                    UPDATE identities
                    SET public_id = $public, enc_public_key = $enc, sign_public_key = $sign
                    WHERE owner_key_hash = $owner;
                    """;
                update.Parameters.Add("$public", SqliteType.Text).Value = nextId;
                update.Parameters.Add("$enc", SqliteType.Blob).Value = encPublicKey;
                update.Parameters.Add("$sign", SqliteType.Blob).Value = signPublicKey;
                update.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
                if (update.ExecuteNonQuery() != 1)
                {
                    return IdentityWrite.Conflict;
                }
            }

            using (var letters = connection.CreateCommand())
            {
                letters.Transaction = transaction;
                letters.CommandText = "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'letters';";
                if (letters.ExecuteScalar() is not null)
                {
                    // Letters still name the old id. Move owner, holder, and peer so the traveler stays reachable.
                    foreach (var column in new[] { "owner_public_id", "holder_public_id", "peer_public_id" })
                    {
                        using var move = connection.CreateCommand();
                        move.Transaction = transaction;
                        move.CommandText = "UPDATE letters SET " + column + " = $next WHERE " + column + " = $old;";
                        move.Parameters.Add("$next", SqliteType.Text).Value = nextId;
                        move.Parameters.Add("$old", SqliteType.Text).Value = currentId;
                        move.ExecuteNonQuery();
                    }
                }
            }

            transaction.Commit();
            return IdentityWrite.Created;
        }
        catch (SqliteException)
        {
            return IdentityWrite.Conflict;
        }
    }

    /// <summary>
    /// The signing key for a current public id, or for an id kept as an alias.
    /// An alias returns the archived signing key. Returns null when the id does
    /// not parse or no key is stored.
    /// </summary>
    /// <param name="publicId">A dashed or bare public id.</param>
    /// <returns>The signing SPKI, or null when no key is stored for that id.</returns>
    public byte[]? SigningKey(string publicId)
    {
        if (!PublicId.TryBare(publicId, out var bare))
        {
            return null;
        }

        using var connection = Open();
        using (var current = connection.CreateCommand())
        {
            current.CommandText = "SELECT sign_public_key FROM identities WHERE public_id = $public;";
            current.Parameters.Add("$public", SqliteType.Text).Value = bare;
            if (current.ExecuteScalar() is byte[] sign)
            {
                return sign;
            }
        }

        using var alias = connection.CreateCommand();
        alias.CommandText = "SELECT sign_public_key FROM identity_aliases WHERE public_id = $public;";
        alias.Parameters.Add("$public", SqliteType.Text).Value = bare;
        return alias.ExecuteScalar() as byte[];
    }

    /// <summary>
    /// The current identity for an owner key hash. Returns null when the row is
    /// missing or the stored id and keys are not the expected shape.
    /// </summary>
    /// <param name="ownerKeyHash">The desk hash.</param>
    /// <returns>The current identity, or null.</returns>
    public PublicIdentity? FindByOwner(string ownerKeyHash)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT public_id, enc_public_key, sign_public_key
            FROM identities
            WHERE owner_key_hash = $owner;
            """;
        command.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
        return ReadOne(command);
    }

    /// <summary>
    /// Resolves a public id to the owner's current identity. An alias from a
    /// rotation follows the owner hash to that current row. Returns null when
    /// the id does not parse or no identity matches.
    /// </summary>
    /// <param name="publicId">A dashed or bare public id.</param>
    /// <returns>The current identity, or null.</returns>
    public PublicIdentity? FindByPublicId(string publicId)
    {
        if (!PublicId.TryBare(publicId, out var bare))
        {
            return null;
        }

        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT public_id, enc_public_key, sign_public_key
            FROM identities
            WHERE public_id = $public;
            """;
        command.Parameters.Add("$public", SqliteType.Text).Value = bare;
        var direct = ReadOne(command);
        if (direct is not null)
        {
            return direct;
        }

        using var alias = connection.CreateCommand();
        alias.CommandText = "SELECT owner_key_hash FROM identity_aliases WHERE public_id = $public;";
        alias.Parameters.Add("$public", SqliteType.Text).Value = bare;
        return alias.ExecuteScalar() is string owner ? FindByOwner(owner) : null;
    }

    /// <summary>
    /// True when <paramref name="spki"/> is 91 bytes of SubjectPublicKeyInfo for
    /// the P-256 curve. A wrong length, another curve, or a key that fails to
    /// import returns false.
    /// </summary>
    /// <param name="spki">The candidate public key.</param>
    /// <returns>True when the key imports as P-256.</returns>
    public static bool IsP256(byte[] spki)
    {
        if (spki.Length != 91)
        {
            return false;
        }

        try
        {
            using var ecdh = ECDiffieHellman.Create();
            ecdh.ImportSubjectPublicKeyInfo(spki, out _);
            return ecdh.ExportParameters(false).Curve.Oid.Value == "1.2.840.10045.3.1.7";
        }
        catch (CryptographicException)
        {
            return false;
        }
    }

    /// <summary>
    /// Reads one identity from a command that selects the public id and the two
    /// keys. Returns null when no row matches, the id will not format, or either
    /// key is not 91 bytes, so a corrupt row never reaches the formatter.
    /// </summary>
    /// <param name="command">A command that selects public_id, enc_public_key, and sign_public_key.</param>
    /// <returns>The identity, or null when the row is missing or corrupt.</returns>
    private static PublicIdentity? ReadOne(SqliteCommand command)
    {
        using var reader = command.ExecuteReader();
        if (!reader.Read())
        {
            return null;
        }

        var publicId = reader.GetString(0);
        var enc = (byte[])reader.GetValue(1);
        var sign = (byte[])reader.GetValue(2);
        // Corrupt rows must not reach IdentityBody / PublicId.Format (that was a 500).
        if (!PublicId.TryFormat(publicId, out _) || enc.Length != 91 || sign.Length != 91)
        {
            return null;
        }

        return new PublicIdentity(publicId, enc, sign);
    }

    /// <summary>
    /// Turns on WAL journaling and creates the identities and identity alias
    /// tables when they are missing.
    /// </summary>
    private void Ensure()
    {
        using var connection = Open();
        using (var wal = connection.CreateCommand())
        {
            wal.CommandText = "PRAGMA journal_mode = WAL;";
            wal.ExecuteScalar();
        }

        using var command = connection.CreateCommand();
        command.CommandText = """
            CREATE TABLE IF NOT EXISTS identities (
                id TEXT PRIMARY KEY,
                owner_key_hash TEXT NOT NULL UNIQUE,
                public_id TEXT NOT NULL UNIQUE,
                enc_public_key BLOB NOT NULL,
                sign_public_key BLOB NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS identity_aliases (
                public_id TEXT PRIMARY KEY,
                owner_key_hash TEXT NOT NULL,
                enc_public_key BLOB NOT NULL,
                sign_public_key BLOB NOT NULL
            );
            """;
        command.ExecuteNonQuery();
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
