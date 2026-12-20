using System.Globalization;
using System.Security.Cryptography;
using Microsoft.Data.Sqlite;

namespace Quoin;

/// <summary>
/// The share link returned when an edition is sealed. The token is the bearer
/// secret handed back once; the proof row stores only its hash, along with when
/// the link expires and when the edition was sealed.
/// </summary>
/// <param name="EditionId">The new edition id.</param>
/// <param name="ProofId">The new proof id.</param>
/// <param name="ContentHash">The hash stored with the snapshot.</param>
/// <param name="Token">The raw share token. Returned once and never stored.</param>
/// <param name="ExpiresAt">When the proof stops being live.</param>
/// <param name="SealedAt">When the edition was sealed.</param>
public sealed record SealedLink(
    string EditionId,
    string ProofId,
    string ContentHash,
    string Token,
    string ExpiresAt,
    string SealedAt);

/// <summary>
/// One mark stored on a sealed edition: the block and range it sits on, its
/// kind, and the cipher envelope kept in the body. Label may be left unset.
/// </summary>
/// <param name="Id">The mark id.</param>
/// <param name="BlockId">The block the mark sits on. Sealed marks use the name sealed.</param>
/// <param name="RangeStart">The first character of the range.</param>
/// <param name="RangeEnd">The character after the range.</param>
/// <param name="Kind">The mark kind.</param>
/// <param name="Body">The cipher envelope stored as the mark body.</param>
/// <param name="Label">An optional label.</param>
/// <param name="CreatedAt">When the mark was stored.</param>
public sealed record MarkRow(
    string Id,
    string BlockId,
    int RangeStart,
    int RangeEnd,
    string Kind,
    string Body,
    string? Label,
    string CreatedAt);

/// <summary>
/// The owner's wrapped copy of the share link, together with the marks stored
/// on that edition.
/// </summary>
/// <param name="LinkWrap">The stored wrap JSON, or an empty string on an older row.</param>
/// <param name="Marks">Marks on the edition, oldest first.</param>
public sealed record OwnerMarks(string LinkWrap, IReadOnlyList<MarkRow> Marks);

/// <summary>
/// A sealed edition whose proof is still live. It carries the document snapshot,
/// the content hash, the seal time, and the marks collected so far.
/// </summary>
/// <param name="EditionId">The edition id.</param>
/// <param name="ProofId">The live proof id.</param>
/// <param name="ContentHash">The hash of the frozen document.</param>
/// <param name="DocumentJson">The frozen cipher envelope.</param>
/// <param name="SealedAt">When the edition was sealed.</param>
/// <param name="Marks">Marks collected so far, oldest first.</param>
public sealed record LiveEdition(
    string EditionId,
    string ProofId,
    string ContentHash,
    string DocumentJson,
    string SealedAt,
    IReadOnlyList<MarkRow> Marks);

/// <summary>
/// SQLite store for sealed editions, the share proofs that point at them, and
/// the marks left on those editions. The update trigger keeps the snapshot
/// fixed and allows only clearing the source draft or rotating the owner key.
/// </summary>
public sealed class EditionStore
{
    private readonly string _connectionString;

    /// <summary>
    /// Opens or creates the database at <paramref name="databasePath"/>. The path
    /// must stay outside wwwroot. The directory is created with foreign keys
    /// enabled, and the schema is ensured before the store is used.
    /// </summary>
    /// <param name="databasePath">Where the SQLite file lives.</param>
    /// <exception cref="InvalidOperationException">Thrown when the resolved path sits under wwwroot.</exception>
    public EditionStore(string databasePath)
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
    /// Writes an edition and its first proof in one transaction. The raw share
    /// token is returned on the link and only its hash is stored. The proof
    /// expires <paramref name="days"/> after the seal time.
    /// </summary>
    /// <param name="draftId">The draft this edition was sealed from.</param>
    /// <param name="ownerKeyHash">The desk hash that owns the edition.</param>
    /// <param name="envelopeJson">The sealed-link cipher envelope.</param>
    /// <param name="contentHash">The hash stored with the snapshot.</param>
    /// <param name="linkWrap">The owner's wrap of the link key.</param>
    /// <param name="pageCount">The booklet size.</param>
    /// <param name="thicknessMm">Paper thickness in millimetres.</param>
    /// <param name="days">How many days the proof stays live.</param>
    /// <returns>The new ids, hash, expiry, and the raw token.</returns>
    public SealedLink Insert(
        string draftId,
        string ownerKeyHash,
        string envelopeJson,
        string contentHash,
        string linkWrap,
        int pageCount,
        decimal thicknessMm,
        int days)
    {
        var created = DateTime.UtcNow;
        var sealedAt = Format(created);
        var expiresAt = Format(created.AddDays(days));
        var editionId = NewId();
        var proofId = NewId();
        var token = DeskKey.Create();

        using var connection = Open();
        using var transaction = connection.BeginTransaction();

        using (var edition = connection.CreateCommand())
        {
            edition.Transaction = transaction;
            edition.CommandText = """
                INSERT INTO editions (
                    id, draft_id, owner_key_hash, content_hash, document_json,
                    page_count, thickness_mm, sealed_at, link_wrap)
                VALUES (
                    $id, $draft, $owner, $hash, $document,
                    $pages, $thickness, $sealed, $wrap);
                """;
            edition.Parameters.Add("$id", SqliteType.Text).Value = editionId;
            edition.Parameters.Add("$draft", SqliteType.Text).Value = draftId;
            edition.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
            edition.Parameters.Add("$hash", SqliteType.Text).Value = contentHash;
            edition.Parameters.Add("$document", SqliteType.Text).Value = envelopeJson;
            edition.Parameters.Add("$pages", SqliteType.Integer).Value = pageCount;
            edition.Parameters.Add("$thickness", SqliteType.Real).Value = (double)thicknessMm;
            edition.Parameters.Add("$sealed", SqliteType.Text).Value = sealedAt;
            edition.Parameters.Add("$wrap", SqliteType.Text).Value = linkWrap;
            edition.ExecuteNonQuery();
        }

        using (var proof = connection.CreateCommand())
        {
            proof.Transaction = transaction;
            proof.CommandText = """
                INSERT INTO proofs (
                    id, edition_id, token_hash, expires_at, revoked_at, created_at)
                VALUES ($id, $edition, $hash, $expires, NULL, $created);
                """;
            proof.Parameters.Add("$id", SqliteType.Text).Value = proofId;
            proof.Parameters.Add("$edition", SqliteType.Text).Value = editionId;
            // Only the hash is stored. The raw token leaves on the returned link.
            proof.Parameters.Add("$hash", SqliteType.Text).Value = DeskKey.Hash(token);
            proof.Parameters.Add("$expires", SqliteType.Text).Value = expiresAt;
            proof.Parameters.Add("$created", SqliteType.Text).Value = sealedAt;
            proof.ExecuteNonQuery();
        }

        transaction.Commit();
        return new SealedLink(editionId, proofId, contentHash, token, expiresAt, sealedAt);
    }

    /// <summary>
    /// Loads the edition for a live proof with this token hash, including its marks.
    /// Returns null when the proof is missing, revoked, or past its expiry.
    /// </summary>
    /// <param name="tokenHash">SHA-256 of the share token. The raw token is not passed here.</param>
    /// <returns>The live edition, or null when the proof cannot be opened.</returns>
    public LiveEdition? FindLive(string tokenHash)
    {
        using var connection = Open();
        if (!TryReadLive(connection, null, tokenHash, out var editionId, out var proofId, out var contentHash, out var document, out var sealedAt))
        {
            return null;
        }

        return new LiveEdition(editionId, proofId, contentHash, document, sealedAt, ReadMarks(connection, null, editionId));
    }

    /// <summary>
    /// Returns the link wrap and marks when <paramref name="editionId"/> belongs
    /// to <paramref name="ownerKeyHash"/>. Returns null when the edition is missing
    /// or the owner hash does not match.
    /// </summary>
    /// <param name="editionId">The edition id.</param>
    /// <param name="ownerKeyHash">The desk hash that must own the edition.</param>
    /// <returns>The wrap and marks, or null when the edition is not this desk's.</returns>
    public OwnerMarks? MarksForOwner(string editionId, string ownerKeyHash)
    {
        using var connection = Open();
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT link_wrap
            FROM editions
            WHERE id = $id AND owner_key_hash = $owner;
            """;
        command.Parameters.Add("$id", SqliteType.Text).Value = editionId;
        command.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
        var found = command.ExecuteScalar();
        if (found is not string linkWrap)
        {
            return null;
        }

        return new OwnerMarks(linkWrap, ReadMarks(connection, null, editionId));
    }

    /// <summary>
    /// Revokes a proof owned by this key hash. A proof that is already revoked
    /// still counts as success and keeps its original timestamp. Returns false
    /// when the proof is missing or belongs to someone else.
    /// </summary>
    /// <param name="proofId">The proof id.</param>
    /// <param name="ownerKeyHash">The desk hash that must own the edition.</param>
    /// <returns>True when the proof is this desk's, whether or not it was already revoked.</returns>
    public bool Revoke(string proofId, string ownerKeyHash)
    {
        var now = Format(DateTime.UtcNow);
        using var connection = Open();
        using var transaction = connection.BeginTransaction();

        string? revoked;
        using (var read = connection.CreateCommand())
        {
            read.Transaction = transaction;
            read.CommandText = """
                SELECT p.revoked_at
                FROM proofs p
                JOIN editions e ON e.id = p.edition_id
                WHERE p.id = $id AND e.owner_key_hash = $owner;
                """;
            read.Parameters.Add("$id", SqliteType.Text).Value = proofId;
            read.Parameters.Add("$owner", SqliteType.Text).Value = ownerKeyHash;
            using var reader = read.ExecuteReader();
            if (!reader.Read())
            {
                return false;
            }

            revoked = reader.IsDBNull(0) ? null : reader.GetString(0);
        }

        if (revoked is null)
        {
            using var update = connection.CreateCommand();
            update.Transaction = transaction;
            update.CommandText = """
                UPDATE proofs
                SET revoked_at = $now
                WHERE id = $id AND revoked_at IS NULL;
                """;
            update.Parameters.Add("$now", SqliteType.Text).Value = now;
            update.Parameters.Add("$id", SqliteType.Text).Value = proofId;
            update.ExecuteNonQuery();
        }

        transaction.Commit();
        return true;
    }

    /// <summary>
    /// Stores a sealed mark on a live proof. The row uses block and kind sealed,
    /// range 0 to 0, and the cipher envelope as its body. Returns null when the
    /// token hash does not name a live proof.
    /// </summary>
    /// <param name="tokenHash">SHA-256 of the share token.</param>
    /// <param name="envelopeJson">The canonical mark envelope.</param>
    /// <returns>The stored mark, or null when the proof is not live.</returns>
    public MarkRow? AddMark(string tokenHash, string envelopeJson)
    {
        using var connection = Open();
        using var transaction = connection.BeginTransaction();
        if (!TryReadLive(connection, transaction, tokenHash, out var editionId, out var proofId, out _, out _, out _))
        {
            return null;
        }

        var row = new MarkRow(
            NewId(),
            "sealed",
            0,
            0,
            "sealed",
            envelopeJson,
            null,
            Format(DateTime.UtcNow));

        using (var insert = connection.CreateCommand())
        {
            insert.Transaction = transaction;
            insert.CommandText = """
                INSERT INTO marks (
                    id, edition_id, proof_id, block_id, range_start, range_end,
                    kind, body, label, created_at)
                VALUES (
                    $id, $edition, $proof, $block, $start, $end,
                    $kind, $body, $label, $created);
                """;
            insert.Parameters.Add("$id", SqliteType.Text).Value = row.Id;
            insert.Parameters.Add("$edition", SqliteType.Text).Value = editionId;
            insert.Parameters.Add("$proof", SqliteType.Text).Value = proofId;
            insert.Parameters.Add("$block", SqliteType.Text).Value = row.BlockId;
            insert.Parameters.Add("$start", SqliteType.Integer).Value = row.RangeStart;
            insert.Parameters.Add("$end", SqliteType.Integer).Value = row.RangeEnd;
            insert.Parameters.Add("$kind", SqliteType.Text).Value = row.Kind;
            insert.Parameters.Add("$body", SqliteType.Text).Value = row.Body;
            insert.Parameters.Add("$label", SqliteType.Text).Value = (object?)row.Label ?? DBNull.Value;
            insert.Parameters.Add("$created", SqliteType.Text).Value = row.CreatedAt;
            insert.ExecuteNonQuery();
        }

        transaction.Commit();
        return row;
    }

    /// <summary>
    /// Looks up a proof by token hash and, when it is unrevoked and unexpired,
    /// copies out the proof id and the edition fields. FindLive and AddMark both
    /// use this, the latter inside its write transaction.
    /// </summary>
    /// <param name="connection">The open connection.</param>
    /// <param name="transaction">The write transaction, or null for a read.</param>
    /// <param name="tokenHash">SHA-256 of the share token.</param>
    /// <param name="editionId">The edition id on success.</param>
    /// <param name="proofId">The proof id on success.</param>
    /// <param name="contentHash">The stored content hash on success.</param>
    /// <param name="document">The frozen envelope on success.</param>
    /// <param name="sealedAt">The seal time on success.</param>
    /// <returns>True when the proof is live. Missing, revoked, and expired proofs all return false.</returns>
    private static bool TryReadLive(
        SqliteConnection connection,
        SqliteTransaction? transaction,
        string tokenHash,
        out string editionId,
        out string proofId,
        out string contentHash,
        out string document,
        out string sealedAt)
    {
        editionId = "";
        proofId = "";
        contentHash = "";
        document = "";
        sealedAt = "";

        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            SELECT p.id, p.expires_at, p.revoked_at, e.id, e.content_hash, e.document_json, e.sealed_at
            FROM proofs p
            JOIN editions e ON e.id = p.edition_id
            WHERE p.token_hash = $hash;
            """;
        command.Parameters.Add("$hash", SqliteType.Text).Value = tokenHash;
        using var reader = command.ExecuteReader();
        if (!reader.Read())
        {
            return false;
        }

        var revoked = !reader.IsDBNull(2);
        if (!IsLive(reader.GetString(1), revoked))
        {
            // Expired and revoked proofs look the same as an unknown token to the caller.
            return false;
        }

        proofId = reader.GetString(0);
        editionId = reader.GetString(3);
        contentHash = reader.GetString(4);
        document = reader.GetString(5);
        sealedAt = reader.GetString(6);
        return true;
    }

    /// <summary>
    /// Reads every mark on an edition, oldest first, with the id as a tiebreak.
    /// </summary>
    /// <param name="connection">The open connection.</param>
    /// <param name="transaction">The surrounding transaction, or null.</param>
    /// <param name="editionId">The edition whose marks are read.</param>
    /// <returns>The marks in stored order.</returns>
    private static List<MarkRow> ReadMarks(SqliteConnection connection, SqliteTransaction? transaction, string editionId)
    {
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            SELECT id, block_id, range_start, range_end, kind, body, label, created_at
            FROM marks
            WHERE edition_id = $edition
            ORDER BY created_at ASC, id ASC;
            """;
        command.Parameters.Add("$edition", SqliteType.Text).Value = editionId;
        using var reader = command.ExecuteReader();
        var marks = new List<MarkRow>();
        while (reader.Read())
        {
            marks.Add(new MarkRow(
                reader.GetString(0),
                reader.GetString(1),
                reader.GetInt32(2),
                reader.GetInt32(3),
                reader.GetString(4),
                reader.GetString(5),
                reader.IsDBNull(6) ? null : reader.GetString(6),
                reader.GetString(7)));
        }

        return marks;
    }

    /// <summary>
    /// True when the proof is unrevoked and <paramref name="expiresAt"/> is a UTC
    /// timestamp of the form yyyy-MM-ddTHH:mm:ssZ that is still strictly after now.
    /// </summary>
    /// <param name="expiresAt">The stored expiry text.</param>
    /// <param name="revoked">True when revoked_at is set.</param>
    /// <returns>True only when the proof can still be opened.</returns>
    private static bool IsLive(string expiresAt, bool revoked)
    {
        if (revoked)
        {
            return false;
        }

        if (!DateTime.TryParseExact(
                expiresAt,
                "yyyy-MM-dd'T'HH:mm:ss'Z'",
                CultureInfo.InvariantCulture,
                DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal,
                out var expires))
        {
            return false;
        }

        return expires > DateTime.UtcNow;
    }

    /// <summary>
    /// Writes <paramref name="utc"/> in universal time as yyyy-MM-ddTHH:mm:ssZ.
    /// That is the form stored on edition and proof rows and parsed by <see cref="IsLive"/>.
    /// </summary>
    /// <param name="utc">The time to format.</param>
    /// <returns>The stored timestamp text.</returns>
    private static string Format(DateTime utc)
    {
        return utc.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// A new primary key: 16 random bytes rendered as 32 lowercase hex characters.
    /// </summary>
    /// <returns>The new id.</returns>
    private static string NewId()
    {
        return Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
    }

    /// <summary>
    /// Turns on WAL journaling and creates the edition, proof, and mark tables.
    /// Adds link_wrap when an older database lacks it, then rebuilds the trigger
    /// that keeps a sealed snapshot fixed. That trigger allows only clearing the
    /// draft id or changing the owner key hash, and a previous copy is dropped
    /// first so it cannot linger.
    /// </summary>
    private void Ensure()
    {
        using var connection = Open();
        using (var wal = connection.CreateCommand())
        {
            wal.CommandText = "PRAGMA journal_mode = WAL;";
            wal.ExecuteScalar();
        }

        using (var tables = connection.CreateCommand())
        {
            tables.CommandText = """
                CREATE TABLE IF NOT EXISTS editions (
                    id TEXT PRIMARY KEY,
                    draft_id TEXT REFERENCES drafts(id) ON DELETE SET NULL,
                    owner_key_hash TEXT NOT NULL,
                    content_hash TEXT NOT NULL,
                    document_json TEXT NOT NULL,
                    page_count INTEGER NOT NULL,
                    thickness_mm REAL NOT NULL,
                    sealed_at TEXT NOT NULL,
                    link_wrap TEXT NOT NULL DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS proofs (
                    id TEXT PRIMARY KEY,
                    edition_id TEXT NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
                    token_hash TEXT NOT NULL UNIQUE,
                    expires_at TEXT NOT NULL,
                    revoked_at TEXT,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS marks (
                    id TEXT PRIMARY KEY,
                    edition_id TEXT NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
                    proof_id TEXT NOT NULL REFERENCES proofs(id) ON DELETE CASCADE,
                    block_id TEXT NOT NULL,
                    range_start INTEGER NOT NULL,
                    range_end INTEGER NOT NULL,
                    kind TEXT NOT NULL,
                    body TEXT NOT NULL,
                    label TEXT,
                    created_at TEXT NOT NULL
                );
                """;
            tables.ExecuteNonQuery();
        }

        EnsureColumn(connection, "editions", "link_wrap", "link_wrap TEXT NOT NULL DEFAULT ''");

        // IF NOT EXISTS would leave the slice 5 trigger in a database that already has it.
        using (var drop = connection.CreateCommand())
        {
            drop.CommandText = "DROP TRIGGER IF EXISTS editions_reject_update;";
            drop.ExecuteNonQuery();
        }

        // A null draft_id, or an owner-key hash change, but not both and not a snapshot edit.
        using var guard = connection.CreateCommand();
        guard.CommandText = """
            CREATE TRIGGER editions_reject_update
            BEFORE UPDATE ON editions
            FOR EACH ROW
            WHEN NOT (
                NEW.id = OLD.id
                AND NEW.content_hash = OLD.content_hash
                AND NEW.document_json = OLD.document_json
                AND NEW.page_count = OLD.page_count
                AND NEW.thickness_mm = OLD.thickness_mm
                AND NEW.sealed_at = OLD.sealed_at
                AND NEW.link_wrap = OLD.link_wrap
                AND (
                    (
                        NEW.owner_key_hash = OLD.owner_key_hash
                        AND NEW.draft_id IS NULL
                        AND OLD.draft_id IS NOT NULL
                    )
                    OR
                    (
                        NEW.owner_key_hash != OLD.owner_key_hash
                        AND NEW.draft_id IS OLD.draft_id
                    )
                )
            )
            BEGIN
                SELECT RAISE(ABORT, 'edition_immutable');
            END;
            """;
        guard.ExecuteNonQuery();
    }

    /// <summary>
    /// Adds a column when <paramref name="table"/> has no column named
    /// <paramref name="name"/>. <paramref name="definition"/> is the SQL fragment
    /// passed to ALTER TABLE, and an existing column is left alone.
    /// </summary>
    /// <param name="connection">The open connection.</param>
    /// <param name="table">The table name. Callers pass a fixed name.</param>
    /// <param name="name">The column to look for.</param>
    /// <param name="definition">The ADD COLUMN fragment, including the column name.</param>
    private static void EnsureColumn(SqliteConnection connection, string table, string name, string definition)
    {
        using var check = connection.CreateCommand();
        check.CommandText = "SELECT COUNT(*) FROM pragma_table_info('" + table + "') WHERE name = $name;";
        check.Parameters.Add("$name", SqliteType.Text).Value = name;
        if (Convert.ToInt64(check.ExecuteScalar()) == 1)
        {
            return;
        }

        using var alter = connection.CreateCommand();
        alter.CommandText = "ALTER TABLE " + table + " ADD COLUMN " + definition + ";";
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
