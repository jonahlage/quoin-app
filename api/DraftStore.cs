using System.Globalization;
using System.Security.Cryptography;
using Microsoft.Data.Sqlite;

namespace Quoin;

/// <summary>
/// One draft row. The title column is kept for older databases and stays empty; the writing lives in the envelope.
/// </summary>
/// <param name="Id">32 lowercase hex characters.</param>
/// <param name="Title">Always empty on new rows. Older databases may still have a title here.</param>
/// <param name="DocumentJson">The cipher envelope stored in the document column.</param>
public sealed record DraftRow(string Id, string Title, string DocumentJson);

/// <summary>
/// SQLite store for unsealed drafts. Each row is owned by a desk-key hash, and the document column holds the cipher envelope.
/// </summary>
public sealed class DraftStore
{
    /// <summary>The empty document JSON, kept for callers that still name it on the store.</summary>
    public const string EmptyDocument = DocumentJson.Empty;

    private readonly string _connectionString;

    /// <summary>
    /// Open or create the database at <paramref name="databasePath"/>. The file must stay outside wwwroot, and the schema is created before the store is used.
    /// </summary>
    /// <param name="databasePath">Where the SQLite file lives. Relative paths are resolved against the current directory.</param>
    /// <exception cref="InvalidOperationException">Thrown when the resolved path sits under wwwroot, where a static file host could serve it.</exception>
    public DraftStore(string databasePath)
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

    /// <summary>Absolute path of the SQLite file this store opened. Other stores share this path.</summary>
    public string DatabasePath { get; }

    /// <summary>
    /// Insert a draft for this desk and return its new id. The title column stays empty because the writing, including its title, is inside the envelope.
    /// </summary>
    /// <param name="ownerKeyHash">SHA-256 of the desk cookie, as lowercase hex.</param>
    /// <param name="envelopeJson">The canonical draft envelope. The server does not decrypt it.</param>
    /// <returns>The new row, with an empty title.</returns>
    public DraftRow Insert(string ownerKeyHash, string envelopeJson)
    {
        var now = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
        var id = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();

        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO drafts (id, owner_key_hash, title, document_json, created_at, updated_at)
            VALUES ($id, $owner, $title, $document, $created, $updated);
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        command.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
        command.Parameters.Add("$title", SqliteType.Text).Value = "";
        command.Parameters.Add("$document", SqliteType.Text).Value = envelopeJson;
        command.Parameters.Add("$created", SqliteType.Text).Value = now;
        command.Parameters.Add("$updated", SqliteType.Text).Value = now;
        command.ExecuteNonQuery();
        return new DraftRow(id, "", envelopeJson);
    }

    /// <summary>
    /// Load one draft when the id and the desk hash both match. A wrong desk looks the same as a missing draft.
    /// </summary>
    /// <param name="id">The draft id.</param>
    /// <param name="ownerKeyHash">The desk hash that must own the row.</param>
    /// <returns>The row, or null when no row matches both the id and the desk.</returns>
    public DraftRow? Find(string id, string ownerKeyHash)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT id, title, document_json
            FROM drafts
            WHERE id = $id AND owner_key_hash = $owner;
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        command.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
        using var reader = command.ExecuteReader();
        if (!reader.Read())
        {
            return null;
        }

        return new DraftRow(reader.GetString(0), reader.GetString(1), reader.GetString(2));
    }

    /// <summary>
    /// Drafts on this desk, newest update first. Passkey rotation lists by created time instead, so a sign-in does not reshuffle the shelf.
    /// </summary>
    /// <param name="ownerKeyHash">The desk hash whose drafts are listed.</param>
    /// <returns>Ids and envelopes for that desk only.</returns>
    public IReadOnlyList<DeskDraft> List(string ownerKeyHash)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT id, document_json
            FROM drafts
            WHERE owner_key_hash = $owner
            ORDER BY updated_at DESC, id ASC;
            """;
        command.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
        using var reader = command.ExecuteReader();
        var rows = new List<DeskDraft>();
        while (reader.Read())
        {
            rows.Add(new DeskDraft(reader.GetString(0), reader.GetString(1)));
        }

        return rows;
    }

    /// <summary>
    /// Delete one draft owned by this desk. A sealed edition that pointed at it keeps its snapshot; the foreign key only clears the draft id.
    /// </summary>
    /// <param name="id">The draft id.</param>
    /// <param name="ownerKeyHash">The desk hash that must own the row.</param>
    /// <returns>True when exactly one row was deleted.</returns>
    public bool Delete(string id, string ownerKeyHash)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            DELETE FROM drafts
            WHERE id = $id AND owner_key_hash = $owner;
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = id;
        command.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
        return command.ExecuteNonQuery() == 1;
    }

    /// <summary>
    /// Replace the envelope and bump updated_at when the draft belongs to this desk. Returns null when it does not.
    /// </summary>
    /// <param name="id">The draft id.</param>
    /// <param name="ownerKeyHash">The desk hash that must own the row.</param>
    /// <param name="envelopeJson">The new canonical envelope.</param>
    /// <returns>The updated row, or null when the id and desk do not match.</returns>
    public DraftRow? Update(string id, string ownerKeyHash, string envelopeJson)
    {
        var now = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
        using var connection = Open();
        using var transaction = connection.BeginTransaction();

        using (var update = connection.CreateCommand())
        {
            update.Transaction = transaction;
            update.CommandText = """
                UPDATE drafts
                SET title = '', document_json = $document, updated_at = $updated
                WHERE id = $id AND owner_key_hash = $owner;
                """;
            update.Parameters.Add("$id", SqliteType.Text).Value = id;
            update.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
            update.Parameters.Add("$document", SqliteType.Text).Value = envelopeJson;
            update.Parameters.Add("$updated", SqliteType.Text).Value = now;
            update.ExecuteNonQuery();
        }

        DraftRow? row;
        using (var read = connection.CreateCommand())
        {
            read.Transaction = transaction;
            read.CommandText = """
                SELECT id, title, document_json
                FROM drafts
                WHERE id = $id AND owner_key_hash = $owner;
                """;
            read.Parameters.Add("$id", SqliteType.Text).Value = id;
            read.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
            using var reader = read.ExecuteReader();
            if (!reader.Read())
            {
                row = null;
            }
            else
            {
                row = new DraftRow(reader.GetString(0), reader.GetString(1), reader.GetString(2));
            }
        }

        transaction.Commit();
        return row;
    }

    /// <summary>
    /// Turn on WAL and create the drafts table when this database does not have one yet.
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
            CREATE TABLE IF NOT EXISTS drafts (
                id TEXT PRIMARY KEY,
                owner_key_hash TEXT NOT NULL,
                title TEXT NOT NULL,
                document_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """;
        command.ExecuteNonQuery();
    }

    /// <summary>
    /// Open a connection and turn foreign keys on for this session. SQLite does not keep that pragma across connections.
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
