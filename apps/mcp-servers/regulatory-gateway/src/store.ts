/**
 * Local file-backed submission-status store. Represents the gateway's own view
 * of drafts awaiting HUMAN sign-off. This server NEVER transmits to a live
 * regulatory authority — see the safety guard in tools.ts.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';

export type SubmissionStatus = 'pending_review' | 'approved' | 'rejected';

export interface SubmissionRecord {
  submission_id: string;
  case_id: string;
  status: SubmissionStatus;
  validation: { valid: boolean; missing: unknown[]; invalid: unknown[] };
  payload: unknown;
  created_at: string;
  updated_at: string;
}

const FILE = resolve(process.env.REG_GATEWAY_STORE ?? './.submissions/submissions.json');

async function load(): Promise<Record<string, SubmissionRecord>> {
  try {
    return JSON.parse(await readFile(FILE, 'utf8')) as Record<string, SubmissionRecord>;
  } catch {
    return {};
  }
}

async function save(data: Record<string, SubmissionRecord>): Promise<void> {
  await mkdir(dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(data, null, 2), 'utf8');
}

export async function createSubmission(
  case_id: string,
  payload: unknown,
  validation: SubmissionRecord['validation'],
): Promise<SubmissionRecord> {
  const data = await load();
  const now = new Date().toISOString();
  const rec: SubmissionRecord = {
    submission_id: randomUUID(),
    case_id,
    status: 'pending_review',
    validation,
    payload,
    created_at: now,
    updated_at: now,
  };
  data[rec.submission_id] = rec;
  await save(data);
  return rec;
}

export async function getSubmission(submission_id: string): Promise<SubmissionRecord | null> {
  const data = await load();
  return data[submission_id] ?? null;
}
