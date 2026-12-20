using Microsoft.Data.Sqlite;
using Xunit;

namespace Quoin.Tests;

/// <summary>
/// Opening today's stores against a November database must add the later columns and still read the old rows.
/// </summary>
public sealed class UpgradeTests
{
    /// <summary>
    /// A November file gains peer ids and link wraps, still lists the old letter, and accepts a new library.
    /// Edition document writes stay refused after the upgrade.
    /// </summary>
    /// <remarks>
    /// Side effects: creates a temp sqlite file, opens every store against it, writes a new identity and draft, then deletes the file.
    /// </remarks>
    [Fact]
    public void A_november_database_gains_the_new_columns_and_accepts_a_library()
    {
        var path = Path.Combine(Path.GetTempPath(), "quoin-nov14-" + Guid.NewGuid().ToString("N") + ".sqlite");
        try
        {
            SeedNovember(path);
            // Opening each store is the upgrade: constructors add the columns the November schema lacked.
            var drafts = new DraftStore(path);
            _ = new EditionStore(path);
            var identities = new IdentityStore(path);
            var mail = new MailStore(path, identities);
            _ = new CredentialStore(path);

            var letters = mail.ForPublicId("0123456789abcdef");
            var letter = Assert.Single(letters);
            // The old letter had no peer column; after upgrade the peer id is empty and the row still loads.
            Assert.Equal("", letter.PeerPublicId);
            Assert.Equal("eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", letter.Id);

            using (var connection = Open(path))
            using (var wrap = connection.CreateCommand())
            {
                wrap.CommandText = "SELECT link_wrap FROM editions WHERE id = 'cccccccccccccccccccccccccccccccc';";
                // The new link_wrap column is present and empty on the November edition.
                Assert.Equal("", wrap.ExecuteScalar());
            }

            using var material = TestVault.Create();
            var owner = new string('a', 64);
            Assert.Equal(IdentityWrite.Created, identities.Put(owner, material.EncSpki, material.SignSpki));
            var draft = drafts.Insert(owner, TestVault.OpaqueDraft());
            Assert.Equal(32, draft.Id.Length);
            Assert.Equal(material.PublicId, identities.FindByOwner(owner)!.PublicId);

            using (var connection = Open(path))
            using (var update = connection.CreateCommand())
            {
                // The edition trigger must still refuse a document rewrite after the schema upgrade.
                update.CommandText = "UPDATE editions SET document_json = '{\"v\":2}' WHERE id = 'cccccccccccccccccccccccccccccccc';";
                Assert.Throws<SqliteException>(() => update.ExecuteNonQuery());
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
    }

    /// <summary>
    /// Open a read-write sqlite connection to <paramref name="path"/>.
    /// </summary>
    /// <param name="path">Absolute path of the database file.</param>
    /// <returns>An open connection. The caller disposes it.</returns>
    /// <remarks>
    /// Side effects: opens the file.
    /// </remarks>
    private static SqliteConnection Open(string path)
    {
        var connection = new SqliteConnection("Data Source=" + path);
        connection.Open();
        return connection;
    }

    /// <summary>
    /// Build the November schema, before peer ids and link wraps. Opening the stores has to add those columns and still read the old letter.
    /// </summary>
    /// <param name="path">Absolute path of the sqlite file to create.</param>
    /// <remarks>
    /// Side effects: creates the file and inserts one draft, edition, letter, and credential from 2026-11-14.
    /// </remarks>
    private static void SeedNovember(string path)
    {
        using var connection = Open(path);
        using var command = connection.CreateCommand();
        command.CommandText = """
            CREATE TABLE drafts (
                id TEXT PRIMARY KEY,
                owner_key_hash TEXT NOT NULL,
                title TEXT NOT NULL,
                document_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE editions (
                id TEXT PRIMARY KEY,
                draft_id TEXT REFERENCES drafts(id) ON DELETE SET NULL,
                owner_key_hash TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                document_json TEXT NOT NULL,
                page_count INTEGER NOT NULL,
                thickness_mm REAL NOT NULL,
                sealed_at TEXT NOT NULL
            );
            CREATE TABLE proofs (
                id TEXT PRIMARY KEY,
                edition_id TEXT NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at TEXT NOT NULL,
                revoked_at TEXT,
                created_at TEXT NOT NULL
            );
            CREATE TABLE marks (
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
            CREATE TABLE credentials (
                id TEXT PRIMARY KEY,
                credential_id BLOB NOT NULL UNIQUE,
                public_key BLOB NOT NULL,
                sign_count INTEGER NOT NULL,
                owner_key_hash TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            );
            CREATE TABLE sessions (
                id TEXT PRIMARY KEY,
                credential_id TEXT NOT NULL REFERENCES credentials(id) ON DELETE CASCADE,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE identities (
                id TEXT PRIMARY KEY,
                owner_key_hash TEXT NOT NULL UNIQUE,
                public_id TEXT NOT NULL UNIQUE,
                enc_public_key BLOB NOT NULL,
                sign_public_key BLOB NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE friends (
                owner_key_hash TEXT PRIMARY KEY,
                ciphertext BLOB NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE key_backups (
                owner_key_hash TEXT PRIMARY KEY,
                ciphertext BLOB NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE letters (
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
                updated_at TEXT NOT NULL
            );
            INSERT INTO drafts (id, owner_key_hash, title, document_json, created_at, updated_at)
            VALUES (
                'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
                '',
                '{"v":1}',
                '2026-11-14T00:00:00Z',
                '2026-11-14T00:00:00Z');
            INSERT INTO editions (
                id, draft_id, owner_key_hash, content_hash, document_json, page_count, thickness_mm, sealed_at)
            VALUES (
                'cccccccccccccccccccccccccccccccc',
                'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
                'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
                '{"v":1}',
                1,
                0.1,
                '2026-11-14T00:00:00Z');
            INSERT INTO letters (
                id, owner_public_id, holder_public_id, permission, content_hash, permission_signature,
                original_envelope, envelope, sections_json, in_flight, updated_at)
            VALUES (
                'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
                '0123456789abcdef',
                '0123456789abcdef',
                'read',
                'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
                X'00',
                '{"v":1}',
                '{"v":1}',
                '[]',
                0,
                '2026-11-14T00:00:00Z');
            INSERT INTO credentials (id, credential_id, public_key, sign_count, owner_key_hash, created_at)
            VALUES (
                'ffffffffffffffffffffffffffffffff',
                X'01020304',
                X'09090909',
                4,
                'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
                '2026-11-14T00:00:00Z');
            """;
        command.ExecuteNonQuery();
    }
}
