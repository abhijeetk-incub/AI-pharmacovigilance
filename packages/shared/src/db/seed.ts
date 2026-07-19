import { closeDb } from './index.js';
import { runSqlFile } from './run-sql.js';

/** Load the dev terminology dictionary + 10 sample AE cases (idempotent). */
async function main(): Promise<void> {
  await runSqlFile('infra/db/schema.sql'); // ensure schema exists first
  await runSqlFile('infra/db/seed.sql');
  await closeDb();
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exitCode = 1;
});
