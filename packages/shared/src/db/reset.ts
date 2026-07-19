import { getPool, closeDb } from './index.js';
import { runSqlFile } from './run-sql.js';

/**
 * DROP the public schema and rebuild from schema.sql + seed.sql.
 * DEV/TEST ONLY. Refuses to run against a URL that looks like production.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL ?? '';
  if (/prod|production/i.test(url) && process.env.ALLOW_DB_RESET !== 'yes') {
    throw new Error('Refusing to reset a production-looking DATABASE_URL. Set ALLOW_DB_RESET=yes to override.');
  }
  const pool = getPool();
  await pool.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  console.log('✓ dropped and recreated public schema');
  await runSqlFile('infra/db/schema.sql');
  await runSqlFile('infra/db/seed.sql');
  await closeDb();
}

main().catch((err) => {
  console.error('Reset failed:', err);
  process.exitCode = 1;
});
