# document-storage MCP server (`@pv/mcp-document-storage`)

Stores case documents: PDFs, scanned forms/faxes (images), and audio +
transcripts. Local-disk driver for dev; S3-compatible seam for prod.

| Tool | Purpose |
| --- | --- |
| `upload_document` | Store base64 bytes for a case → returns `document_id`. |
| `get_document` | Retrieve: small files inline (base64), large files as a temporary signed URL. |
| `list_case_documents` | Metadata for all of a case's documents. |

- Allowed MIME types: PDF, PNG/JPEG/TIFF/WebP, MP3/WAV, plain text.
- Files ≥ 256 KB (or `force_url: true`) return a signed URL rather than raw bytes.
- **Prod:** implement an S3 `StorageDriver` in `src/driver.ts` and set
  `DOC_STORAGE_DRIVER=s3`. Use SSE-KMS on the bucket (see `infra/ENCRYPTION.md`).

## Run standalone

```bash
pnpm --filter @pv/mcp-document-storage start
```
