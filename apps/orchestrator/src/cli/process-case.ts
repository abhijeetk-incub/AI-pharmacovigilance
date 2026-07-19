#!/usr/bin/env tsx
/** Run one case through the full pipeline synchronously (local testing). */
import { closeDb } from '@pv/shared/db';
import { llmMode } from '../llm.js';
import { processCase } from '../workflow.js';
import { initObservability, shutdownObservability } from '../observability/index.js';

async function main(): Promise<void> {
  initObservability();
  const caseId = process.argv.slice(2).find((a) => a !== '--');
  if (!caseId) {
    console.error('usage: pnpm --filter @pv/orchestrator process-case -- <case_id>');
    process.exit(1);
  }
  console.log(`Processing case ${caseId} (LLM mode: ${llmMode()})\n`);
  const result = await processCase(caseId, {
    onEvent: (e) => {
      if (e.type === 'status') console.log(`  → status: ${e.status}`);
      else if (e.type === 'agent')
        console.log(`  ✓ ${e.agent} [${e.state}] ${e.latencyMs}ms — ${e.summary}`);
      else if (e.type === 'error') console.log(`  ✗ ERROR: ${e.error}`);
    },
  });
  console.log(`\nFinal status: ${result.finalStatus}`);
  await shutdownObservability();
  await closeDb();
  if (result.finalStatus === 'failed') process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
