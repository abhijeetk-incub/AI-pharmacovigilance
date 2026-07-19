#!/usr/bin/env tsx
/**
 * Ingest unread AE emails from the mock (or configured) email provider:
 * fetch_unread_ae_emails -> create_case (source_channel: 'email') ->
 * mark_email_processed -> processCase() through the full 8-agent pipeline.
 *
 * Run: pnpm --filter @pv/orchestrator ingest-email
 */
import { dispatch } from '@pv/mcp-kit';
import { tools as emailTools } from '@pv/mcp-email-ingestion/tools';
import { closeDb } from '@pv/shared/db';
import { runTool } from '../mcp-registry.js';
import { llmMode } from '../llm.js';
import { processCase } from '../workflow.js';
import { initObservability, shutdownObservability } from '../observability/index.js';

interface EmailMessage {
  id: string;
  from: string;
  subject: string;
  body: string;
}

async function main(): Promise<void> {
  initObservability();
  console.log(`Checking mailbox for unread AE reports (LLM mode: ${llmMode()})...\n`);

  const { count, messages } = await dispatch<{ count: number; messages: EmailMessage[] }>(
    emailTools,
    'fetch_unread_ae_emails',
    { mailbox: 'pv-intake' },
  );
  console.log(`Found ${count} AE-looking email(s).`);
  messages.forEach((m) => console.log(`  - [${m.id}] from ${m.from}: "${m.subject}"`));

  if (count === 0) {
    console.log('\nNothing to ingest. (Already processed? Reset ./.mailbox/mailbox.json to re-seed.)');
    await shutdownObservability();
    await closeDb();
    return;
  }

  for (const email of messages) {
    console.log(`\n=== Ingesting email ${email.id} ===`);
    const { case_id } = await runTool<{ case_id: string }>('create_case', {
      source_channel: 'email',
      raw_input: `From: ${email.from}\nSubject: ${email.subject}\n\n${email.body}`,
    });
    console.log(`  created case ${case_id}`);

    await dispatch(emailTools, 'mark_email_processed', { email_id: email.id });
    console.log(`  marked ${email.id} as processed`);

    console.log(`  running pipeline...`);
    const result = await processCase(case_id, {
      onEvent: (e) => {
        if (e.type === 'agent') console.log(`    ✓ ${e.agent} [${e.state}] — ${e.summary}`);
        if (e.type === 'error') console.log(`    ✗ ${e.error}`);
      },
    });
    console.log(`  final status: ${result.finalStatus}`);
  }

  await shutdownObservability();
  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
