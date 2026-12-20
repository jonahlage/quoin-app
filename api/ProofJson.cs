using System.Text;

namespace Quoin;

/// <summary>
/// JSON the seal route returns to the owner: the new ids, the content hash, and the token that opens the proof.
/// </summary>
public static class ProofJson
{
    /// <summary>
    /// The seal response. The token is in this body once. It is not written into the proof row.
    /// </summary>
    /// <param name="link">The ids, hash, expiry, and raw token returned from the insert.</param>
    /// <returns>JSON with editionId, proofId, contentHash, expiresAt, and token.</returns>
    public static string Seal(SealedLink link)
    {
        var sb = new StringBuilder();
        sb.Append("{\"editionId\":");
        DocumentJson.AppendQuoted(sb, link.EditionId);
        sb.Append(",\"proofId\":");
        DocumentJson.AppendQuoted(sb, link.ProofId);
        sb.Append(",\"contentHash\":");
        DocumentJson.AppendQuoted(sb, link.ContentHash);
        sb.Append(",\"expiresAt\":");
        DocumentJson.AppendQuoted(sb, link.ExpiresAt);
        sb.Append(",\"token\":");
        // The raw token leaves the server only in this response. Later lookups hash it.
        DocumentJson.AppendQuoted(sb, link.Token);
        sb.Append('}');
        return sb.ToString();
    }

    /// <summary>
    /// The public proof: hash, seal time, the frozen document, and the marks collected so far.
    /// </summary>
    /// <param name="edition">A live edition loaded by proof token.</param>
    /// <returns>JSON a holder of the link can read. The document and marks are already stored JSON and are appended raw.</returns>
    public static string Proof(LiveEdition edition)
    {
        var sb = new StringBuilder();
        sb.Append("{\"contentHash\":");
        DocumentJson.AppendQuoted(sb, edition.ContentHash);
        sb.Append(",\"sealedAt\":");
        DocumentJson.AppendQuoted(sb, edition.SealedAt);
        sb.Append(",\"document\":");
        sb.Append(edition.DocumentJson);
        sb.Append(",\"marks\":");
        AppendMarks(sb, edition.Marks);
        sb.Append('}');
        return sb.ToString();
    }

    /// <summary>
    /// Marks for the owner, plus the link wrap when one was stored. A missing wrap is JSON null, not an empty string.
    /// </summary>
    /// <param name="owned">The wrap and marks loaded for the owning desk.</param>
    /// <returns>JSON with linkWrap and marks.</returns>
    public static string Marks(OwnerMarks owned)
    {
        var sb = new StringBuilder();
        sb.Append("{\"linkWrap\":");
        if (owned.LinkWrap.StartsWith('{'))
        {
            // A stored wrap is a JSON object. Older rows may have an empty string, which is not a wrap.
            sb.Append(owned.LinkWrap);
        }
        else
        {
            sb.Append("null");
        }

        sb.Append(",\"marks\":");
        AppendMarks(sb, owned.Marks);
        sb.Append('}');
        return sb.ToString();
    }

    /// <summary>
    /// One stored mark, for the response that follows a successful add.
    /// </summary>
    /// <param name="mark">The row just inserted.</param>
    /// <returns>JSON for that one mark.</returns>
    public static string Mark(MarkRow mark)
    {
        var sb = new StringBuilder();
        AppendMark(sb, mark);
        return sb.ToString();
    }

    /// <summary>
    /// Append a JSON array of marks in the order the store returned them.
    /// </summary>
    /// <param name="sb">The builder receiving the array.</param>
    /// <param name="marks">Marks oldest first.</param>
    private static void AppendMarks(StringBuilder sb, IReadOnlyList<MarkRow> marks)
    {
        sb.Append('[');
        for (var i = 0; i < marks.Count; i++)
        {
            if (i > 0)
            {
                sb.Append(',');
            }

            AppendMark(sb, marks[i]);
        }

        sb.Append(']');
    }

    /// <summary>
    /// Append one mark. The body is already a canonical envelope, so it is written raw.
    /// </summary>
    /// <param name="sb">The builder receiving the object.</param>
    /// <param name="mark">The stored mark.</param>
    private static void AppendMark(StringBuilder sb, MarkRow mark)
    {
        sb.Append("{\"id\":");
        DocumentJson.AppendQuoted(sb, mark.Id);
        sb.Append(",\"envelope\":");
        sb.Append(mark.Body);
        sb.Append(",\"createdAt\":");
        DocumentJson.AppendQuoted(sb, mark.CreatedAt);
        sb.Append('}');
    }
}
