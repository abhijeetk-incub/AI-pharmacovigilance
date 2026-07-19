/**
 * Storage driver seam. Local disk for dev; S3-compatible for prod. Large files
 * are retrieved by signed/temporary URL rather than inlining raw bytes.
 */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { env } from '@pv/shared';

export interface DocMetadata {
  document_id: string;
  case_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

/** Files at or above this size are returned by URL only, never inlined. */
export const INLINE_MAX_BYTES = 256 * 1024;

export const ALLOWED_MIME = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/tiff',
  'image/webp',
  'audio/mpeg',
  'audio/wav',
  'text/plain', // audio transcripts, OCR text
];

export interface StorageDriver {
  put(input: {
    case_id: string;
    filename: string;
    mime_type: string;
    bytes: Buffer;
  }): Promise<DocMetadata>;
  getMeta(document_id: string): Promise<DocMetadata | null>;
  getBytes(document_id: string): Promise<Buffer | null>;
  /** A temporary/"signed" retrieval URL (dev returns a local gateway URL). */
  signedUrl(document_id: string, ttlSeconds?: number): Promise<string>;
  listByCase(case_id: string): Promise<DocMetadata[]>;
}

class LocalStorageDriver implements StorageDriver {
  constructor(private readonly baseDir: string) {}

  private dir(caseId: string): string {
    return resolve(this.baseDir, caseId);
  }
  private metaPath(caseId: string, id: string): string {
    return join(this.dir(caseId), `${id}.meta.json`);
  }
  private dataPath(caseId: string, id: string, filename: string): string {
    return join(this.dir(caseId), `${id}__${filename}`);
  }

  async put(input: {
    case_id: string;
    filename: string;
    mime_type: string;
    bytes: Buffer;
  }): Promise<DocMetadata> {
    const document_id = randomUUID();
    await mkdir(this.dir(input.case_id), { recursive: true });
    await writeFile(this.dataPath(input.case_id, document_id, input.filename), input.bytes);
    const meta: DocMetadata = {
      document_id,
      case_id: input.case_id,
      filename: input.filename,
      mime_type: input.mime_type,
      size_bytes: input.bytes.length,
      created_at: new Date().toISOString(),
    };
    await writeFile(this.metaPath(input.case_id, document_id), JSON.stringify(meta, null, 2));
    return meta;
  }

  private async findMeta(document_id: string): Promise<DocMetadata | null> {
    // Scan case dirs for the metadata file (dev-only convenience).
    try {
      const cases = await readdir(this.baseDir, { withFileTypes: true });
      for (const c of cases) {
        if (!c.isDirectory()) continue;
        try {
          const raw = await readFile(this.metaPath(c.name, document_id), 'utf8');
          return JSON.parse(raw) as DocMetadata;
        } catch {
          /* not in this dir */
        }
      }
    } catch {
      /* base dir missing */
    }
    return null;
  }

  async getMeta(document_id: string): Promise<DocMetadata | null> {
    return this.findMeta(document_id);
  }

  async getBytes(document_id: string): Promise<Buffer | null> {
    const meta = await this.findMeta(document_id);
    if (!meta) return null;
    return readFile(this.dataPath(meta.case_id, document_id, meta.filename));
  }

  async signedUrl(document_id: string, ttlSeconds = 900): Promise<string> {
    // Dev: a pseudo signed URL pointing at a local retrieval gateway.
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    return `http://localhost:${env.ORCHESTRATOR_PORT}/documents/${document_id}?exp=${exp}`;
  }

  async listByCase(case_id: string): Promise<DocMetadata[]> {
    try {
      const entries = await readdir(this.dir(case_id));
      const metas: DocMetadata[] = [];
      for (const e of entries) {
        if (e.endsWith('.meta.json')) {
          metas.push(JSON.parse(await readFile(join(this.dir(case_id), e), 'utf8')) as DocMetadata);
        }
      }
      return metas.sort((a, b) => a.created_at.localeCompare(b.created_at));
    } catch {
      return [];
    }
  }
}

let driver: StorageDriver | undefined;

export function getDriver(): StorageDriver {
  if (driver) return driver;
  if (env.DOC_STORAGE_DRIVER === 's3') {
    throw new Error('DOC_STORAGE_DRIVER=s3 not wired yet — implement an S3 StorageDriver here.');
  }
  driver = new LocalStorageDriver(env.DOC_STORAGE_DIR);
  return driver;
}
