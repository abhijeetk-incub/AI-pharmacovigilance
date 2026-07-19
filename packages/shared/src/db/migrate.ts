import { closeDb } from './index.js';
import { runSqlFile } from './run-sql.js';

/** Apply the canonical schema (idempotent). schema.sql is the source of truth. */
async function main(): Promise<void> {
  await runSqlFile('infra/db/schema.sql');
  await closeDb();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exitCode = 1;
});
