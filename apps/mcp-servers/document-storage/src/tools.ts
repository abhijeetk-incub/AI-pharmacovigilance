/**
 * document-storage MCP tools. Supports PDF, image (scanned forms/faxes), and
 * audio-transcript file types. Large files are returned by signed URL, not raw
 * bytes. Local-disk driver for dev; S3-compatible seam for prod (see driver.ts).
 */
import { defineTool, type ToolDef } from '@pv/mcp-kit';
import { z } from 'zod';
import { ALLOWED_MIME, INLINE_MAX_BYTES, getDriver } from './driver.js';

const upload_document = defineTool({
  name: 'upload_document',
  description:
    'Store a document (PDF / image / audio / transcript) for a case. Accepts base64 bytes. Returns document_id.',
  inputSchema: z.object({
    case_id: z.string().uuid(),
    file_base64: z.string().min(1),
    filename: z.string().min(1),
    mime_type: z.enum(ALLOWED_MIME as [string, ...string[]]),
  }),
  handler: async ({ case_id, file_base64, filename, mime_type }) => {
    const bytes = Buffer.from(file_base64, 'base64');
    if (bytes.length === 0) throw new Error('file_base64 decoded to zero bytes');
    const meta = await getDriver().put({ case_id, filename, mime_type, bytes });
    return { document_id: meta.document_id, size_bytes: meta.size_bytes, filename: meta.filename };
  },
});

const get_document = defineTool({
  name: 'get_document',
  description:
    'Retrieve a document. Small files are returned inline (base64); large files return a temporary signed URL instead of raw bytes.',
  inputSchema: z.object({
    document_id: z.string().uuid(),
    force_url: z.boolean().default(false),
  }),
  handler: async ({ document_id, force_url }) => {
    const driver = getDriver();
    const meta = await driver.getMeta(document_id);
    if (!meta) throw new Error(`document not found: ${document_id}`);
    if (force_url || meta.size_bytes >= INLINE_MAX_BYTES) {
      return { metadata: meta, url: await driver.signedUrl(document_id), inline: false };
    }
    const bytes = await driver.getBytes(document_id);
    return {
      metadata: meta,
      inline: true,
      content_base64: bytes ? bytes.toString('base64') : null,
    };
  },
});

const list_case_documents = defineTool({
  name: 'list_case_documents',
  description: 'List all documents attached to a case (metadata only).',
  inputSchema: z.object({ case_id: z.string().uuid() }),
  handler: async ({ case_id }) => {
    return { documents: await getDriver().listByCase(case_id) };
  },
});

export const tools: Record<string, ToolDef> = {
  upload_document,
  get_document,
  list_case_documents,
};
