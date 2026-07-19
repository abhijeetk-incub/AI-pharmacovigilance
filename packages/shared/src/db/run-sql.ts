import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool } from './index.js';

const here = dirname(fileURLToPath(import.meta.url));
// packages/shared/src/db -> repo root is four levels up.
export const REPO_ROOT = resolve(here, '../../../../');

/** Execute a .sql file (relative to repo root) as a single multi-statement batch. */
export async function runSqlFile(relPath: string): Promise<void> {
  const abs = resolve(REPO_ROOT, relPath);
  const sqlText = await readFile(abs, 'utf8');
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query(sqlText);
    // eslint-disable-next-line no-console
    console.log(`✓ executed ${relPath}`);
  } finally {
    client.release();
  }
}
