#!/usr/bin/env tsx
/** Reset a case to 'intake' and reprocess it — for debugging a single case. */
import { closeDb } from '@pv/shared/db';
import { runTool } from '../mcp-registry.js';
import { processCase } from '../workflow.js';
import { initObservability, shutdownObservability } from '../observability/index.js';

async function main(): Promise<void> {
  initObservability();
  const caseId = process.argv.slice(2).find((a) => a !== '--');
  if (!caseId) {
    console.error('usage: pnpm --filter @pv/orchestrator replay-case -- <case_id>');
    process.exit(1);
  }
  console.log(`Replaying case ${caseId}: resetting to 'intake'...`);
  await runTool('update_case_status', {
    case_id: caseId,
    status: 'intake',
    agent_name: 'orchestrator',
    note: 'manual replay reset',
  });
  const result = await processCase(caseId, {
    onEvent: (e) => {
      if (e.type === 'agent') console.log(`  ✓ ${e.agent} [${e.state}] — ${e.summary}`);
      if (e.type === 'error') console.log(`  ✗ ${e.error}`);
    },
  });
  console.log(`\nFinal status: ${result.finalStatus}`);
  await shutdownObservability();
  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
