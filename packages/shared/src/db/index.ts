import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../env.js';
import * as schema from '../schema/tables.js';

/**
 * Shared Postgres connection pool + Drizzle client. Import `getDb()` where you
 * need query access. pgvector values are passed as parameterized arrays via the
 * `vector` column type — never string-interpolated.
 */
let pool: pg.Pool | undefined;
let db: NodePgDatabase<typeof schema> | undefined;

export function getPool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 10 });
  }
  return pool;
}

export function getDb(): NodePgDatabase<typeof schema> {
  if (!db) {
    db = drizzle(getPool(), { schema });
  }
  return db;
}

export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = undefined;
    db = undefined;
  }
}

export { schema };
export type Db = NodePgDatabase<typeof schema>;
export { runSqlFile, REPO_ROOT } from './run-sql.js';
