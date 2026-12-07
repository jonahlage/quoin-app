using System.Globalization;
using System.Security.Cryptography;
using Microsoft.Data.Sqlite;

namespace Quoin;

/// <summary>
/// A draft handed back after sign-in: its id and the envelope the shelf needs to draw it.
/// </summary>
public sealed record DeskDraft(string Id, string Envelope);

/// <summary>
/// A successful sign-in. The owner key and session token are new secrets for the browser. The drafts are the shelf, oldest first.
/// </summary>
public sealed record DeskRotation(string OwnerKey, string SessionToken, IReadOnlyList<DeskDraft> Drafts);

/// <summary>
/// A stored passkey: the credential id, the public key, the sign counter, and the desk hash it currently unlocks.
/// </summary>
public sealed record StoredCredential(string Id, byte[] CredentialId, byte[] PublicKey, long SignCount, string OwnerKeyHash);

/// <summary>
/// Passkeys and the sessions they open. Signing in rotates the desk hash so an old cookie stops working.
/// </summary>
public sealed class CredentialStore
{
    public const string SessionCookieName = "quoin_session";

    private readonly string _connectionString;

    /// <summary>
    /// Open or create the database at <paramref name="databasePath"/>. The file must stay outside wwwroot.
    /// </summary>
    public CredentialStore(string databasePath)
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

    public string DatabasePath { get; }

    /// <summary>
    /// Cookie flags for the session token. It lasts 14 days, is HttpOnly, and sets Secure only when the request is HTTPS.
    /// </summary>
    public static CookieOptions SessionCookieOptions(HttpRequest request)
    {
        return new CookieOptions
        {
            HttpOnly = true,
            Secure = request.IsHttps,
            SameSite = SameSiteMode.Lax,
            Path = "/",
            MaxAge = TimeSpan.FromDays(14),
            IsEssential = true
        };
    }

    /// <summary>
    /// True when this desk already has a passkey. A second attach is refused so one credential stays one desk.
    /// </summary>
    public bool HasOwner(string ownerKeyHash)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT id
            FROM credentials
            WHERE owner_key_hash = $owner;
            """;
        command.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
        var found = command.ExecuteScalar();
        return found is not null;
    }

    /// <summary>
    /// True when this credential id is already stored. Registration uses it to refuse a key the server has seen.
    /// </summary>
    public bool CredentialIdExists(byte[] credentialId)
    {
        return Find(credentialId) is not null;
    }

    /// <summary>
    /// Load the passkey row for this credential id, or null when it was never attached.
    /// </summary>
    public StoredCredential? Find(byte[] credentialId)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT id, credential_id, public_key, sign_count, owner_key_hash
            FROM credentials
            WHERE credential_id = $id;
            """;
        command.Parameters.Add("$id", SqliteType.Blob).Value = credentialId;
        using var reader = command.ExecuteReader();
        if (!reader.Read())
        {
            return null;
        }

        return new StoredCredential(
            reader.GetString(0),
            (byte[])reader.GetValue(1),
            (byte[])reader.GetValue(2),
            reader.GetInt64(3),
            reader.GetString(4));
    }

    /// <summary>
    /// Store a new passkey for a desk that does not have one. A duplicate credential id or owner hash fails the insert and returns false.
    /// </summary>
    public bool Attach(string ownerKeyHash, byte[] credentialId, byte[] publicKey, long signCount)
    {
        if (ownerKeyHash.Length != 64 || credentialId.Length == 0 || publicKey.Length == 0 || signCount < 0)
        {
            return false;
        }

        var now = Format(DateTime.UtcNow);
        using var connection = Open();
        using var transaction = connection.BeginTransaction();
        try
        {
            using var insert = connection.CreateCommand();
            insert.Transaction = transaction;
            insert.CommandText = """
                INSERT INTO credentials (
                    id, credential_id, public_key, sign_count, owner_key_hash, created_at)
                VALUES ($id, $credential, $key, $count, $owner, $created);
                """;
            insert.Parameters.Add("$id", SqliteType.Text).Value = NewId();
            insert.Parameters.Add("$credential", SqliteType.Blob).Value = credentialId;
            insert.Parameters.Add("$key", SqliteType.Blob).Value = publicKey;
            insert.Parameters.Add("$count", SqliteType.Integer).Value = signCount;
            insert.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
            insert.Parameters.Add("$created", SqliteType.Text).Value = now;
            insert.ExecuteNonQuery();
            transaction.Commit();
            return true;
        }
        catch (SqliteException)
        {
            return false;
        }
    }

    /// <summary>
    /// A reported count of 0 means the authenticator does not keep a counter.
    /// Windows Hello does this even after another browser stored a higher count.
    /// Any other step that does not increase is rejected.
    /// </summary>
    public static bool CounterAccepted(long stored, long next)
    {
        if (next < 0 || stored < 0)
        {
            return false;
        }

        if (next == 0)
        {
            return true;
        }

        return next > stored;
    }

    /// <summary>
    /// Point one table's owner hash at the new desk. Tables that an older database does not have yet are skipped.
    /// </summary>
    private static void MoveOwner(SqliteConnection connection, SqliteTransaction transaction, string table, string newHash, string oldHash)
    {
        using var exists = connection.CreateCommand();
        exists.Transaction = transaction;
        exists.CommandText = "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = $name;";
        exists.Parameters.Add("$name", SqliteType.Text).Value = table;
        if (exists.ExecuteScalar() is null)
        {
            return;
        }

        using var move = connection.CreateCommand();
        move.Transaction = transaction;
        move.CommandText = "UPDATE " + table + " SET owner_key_hash = $owner WHERE owner_key_hash = $old;";
        move.Parameters.Add("$owner", SqliteType.Text).Value = newHash;
        move.Parameters.Add("$old", SqliteType.Text).Value = oldHash;
        move.ExecuteNonQuery();
    }

    /// <summary>
    /// Sign-in after the assertion signature has already been checked. Issues a new desk cookie and session, moves every owned row to the new hash, and returns the drafts in created order.
    /// A counter that is not accepted, or a row that changed under the transaction, returns null.
    /// </summary>
    public DeskRotation? Rotate(byte[] credentialId, long newSignCount)
    {
        if (credentialId.Length == 0 || newSignCount < 0)
        {
            return null;
        }

        using var connection = Open();
        using var transaction = connection.BeginTransaction();
        try
        {
            string rowId;
            string oldHash;
            long storedCount;
            using (var read = connection.CreateCommand())
            {
                read.Transaction = transaction;
                read.CommandText = """
                    SELECT id, sign_count, owner_key_hash
                    FROM credentials
                    WHERE credential_id = $id;
                    """;
                read.Parameters.Add("$id", SqliteType.Blob).Value = credentialId;
                using var reader = read.ExecuteReader();
                if (!reader.Read())
                {
                    return null;
                }

                rowId = reader.GetString(0);
                storedCount = reader.GetInt64(1);
                oldHash = reader.GetString(2);
            }

            if (!CounterAccepted(storedCount, newSignCount))
            {
                return null;
            }

            // Keep a real counter when this authenticator reports none.
            var countToStore = newSignCount == 0 ? storedCount : newSignCount;
            var ownerKey = DeskKey.Create();
            var sessionToken = DeskKey.Create();
            var newHash = DeskKey.Hash(ownerKey);
            var now = Format(DateTime.UtcNow);
            var expires = Format(DateTime.UtcNow.AddDays(14));

            using (var credential = connection.CreateCommand())
            {
                credential.Transaction = transaction;
                credential.CommandText = """
                    UPDATE credentials
                    SET owner_key_hash = $owner, sign_count = $count
                    WHERE id = $id AND owner_key_hash = $old AND sign_count = $stored;
                    """;
                credential.Parameters.Add("$owner", SqliteType.Text).Value = newHash;
                credential.Parameters.Add("$count", SqliteType.Integer).Value = countToStore;
                credential.Parameters.Add("$id", SqliteType.Text).Value = rowId;
                credential.Parameters.Add("$old", SqliteType.Text).Value = oldHash;
                credential.Parameters.Add("$stored", SqliteType.Integer).Value = storedCount;
                if (credential.ExecuteNonQuery() != 1)
                {
                    return null;
                }
            }

            using (var drafts = connection.CreateCommand())
            {
                drafts.Transaction = transaction;
                drafts.CommandText = """
                    UPDATE drafts
                    SET owner_key_hash = $owner
                    WHERE owner_key_hash = $old;
                    """;
                drafts.Parameters.Add("$owner", SqliteType.Text).Value = newHash;
                drafts.Parameters.Add("$old", SqliteType.Text).Value = oldHash;
                drafts.ExecuteNonQuery();
            }

            using (var editions = connection.CreateCommand())
            {
                editions.Transaction = transaction;
                editions.CommandText = """
                    UPDATE editions
                    SET owner_key_hash = $owner
                    WHERE owner_key_hash = $old;
                    """;
                editions.Parameters.Add("$owner", SqliteType.Text).Value = newHash;
                editions.Parameters.Add("$old", SqliteType.Text).Value = oldHash;
                editions.ExecuteNonQuery();
            }

            using (var identities = connection.CreateCommand())
            {
                identities.Transaction = transaction;
                identities.CommandText = """
                    UPDATE identities
                    SET owner_key_hash = $owner
                    WHERE owner_key_hash = $old;
                    """;
                identities.Parameters.Add("$owner", SqliteType.Text).Value = newHash;
                identities.Parameters.Add("$old", SqliteType.Text).Value = oldHash;
                identities.ExecuteNonQuery();
            }

            MoveOwner(connection, transaction, "key_backups", newHash, oldHash);
            MoveOwner(connection, transaction, "friends", newHash, oldHash);
            MoveOwner(connection, transaction, "identity_aliases", newHash, oldHash);

            using (var session = connection.CreateCommand())
            {
                session.Transaction = transaction;
                session.CommandText = """
                    INSERT INTO sessions (id, credential_id, token_hash, expires_at, created_at)
                    VALUES ($id, $credential, $hash, $expires, $created);
                    """;
                session.Parameters.Add("$id", SqliteType.Text).Value = NewId();
                session.Parameters.Add("$credential", SqliteType.Text).Value = rowId;
                session.Parameters.Add("$hash", SqliteType.Text).Value = DeskKey.Hash(sessionToken);
                session.Parameters.Add("$expires", SqliteType.Text).Value = expires;
                session.Parameters.Add("$created", SqliteType.Text).Value = now;
                session.ExecuteNonQuery();
            }

            var titles = new List<DeskDraft>();
            using (var list = connection.CreateCommand())
            {
                list.Transaction = transaction;
                list.CommandText = """
                    SELECT id, document_json
                    FROM drafts
                    WHERE owner_key_hash = $owner
                    ORDER BY created_at ASC, id ASC;
                    """;
                list.Parameters.Add("$owner", SqliteType.Text).Value = newHash;
                using var reader = list.ExecuteReader();
                while (reader.Read())
                {
                    titles.Add(new DeskDraft(reader.GetString(0), reader.GetString(1)));
                }
            }

            transaction.Commit();
            return new DeskRotation(ownerKey, sessionToken, titles);
        }
        catch (SqliteException)
        {
            return null;
        }
    }

    /// <summary>
    /// Turn on WAL and create the credential and session tables when they are missing.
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
            CREATE TABLE IF NOT EXISTS credentials (
                id TEXT PRIMARY KEY,
                credential_id BLOB NOT NULL UNIQUE,
                public_key BLOB NOT NULL,
                sign_count INTEGER NOT NULL,
                owner_key_hash TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                credential_id TEXT NOT NULL REFERENCES credentials(id) ON DELETE CASCADE,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """;
        command.ExecuteNonQuery();
    }

    /// <summary>
    /// Open a connection and turn foreign keys on for this session.
    /// </summary>
    private SqliteConnection Open()
    {
        var connection = new SqliteConnection(_connectionString);
        connection.Open();
        using var foreignKeys = connection.CreateCommand();
        foreignKeys.CommandText = "PRAGMA foreign_keys = ON;";
        foreignKeys.ExecuteNonQuery();
        return connection;
    }

    /// <summary>
    /// Write a UTC timestamp as yyyy-MM-ddTHH:mm:ssZ, the form stored on credential and session rows.
    /// </summary>
    private static string Format(DateTime utc)
    {
        return utc.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// A new primary key: 16 random bytes as 32 lowercase hex characters.
    /// </summary>
    private static string NewId()
    {
        return Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
    }
}
