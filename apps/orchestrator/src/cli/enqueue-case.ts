#!/usr/bin/env tsx
/** Publish a case to the new_case queue to start async processing. */
import { closeConnection } from '../queue/connection.js';
import { publishNewCase } from '../queue/producer.js';

async function main(): Promise<void> {
  const caseId = process.argv.slice(2).find((a) => a !== '--');
  if (!caseId) {
    console.error('usage: pnpm --filter @pv/orchestrator exec tsx src/cli/enqueue-case.ts <case_id>');
    process.exit(1);
  }
  await publishNewCase(caseId);
  console.log(`Enqueued case ${caseId} to new_case.`);
  await closeConnection();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
