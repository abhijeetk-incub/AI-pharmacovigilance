#!/usr/bin/env tsx
/**
 * End-to-end test harness.
 *
 *  1. Seeds a FRESH database with the 10 sample cases.
 *  2. Runs processCase() for each through the full agent pipeline.
 *  3. Asserts:
 *       - every case reaches a terminal status
 *       - every pipeline step is present in agent_task_log
 *       - seriousness classifications match the expected labels
 *       - at least one duplicate pair and one flagged signal are detected
 *       - every regulatory report draft passes validate_e2b_payload
 *  4. Writes a markdown pass/fail summary (per case, per agent).
 *
 * Runs in deterministic mock mode (no API keys required).
 */
import { writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, getPool, runSqlFile } from '@pv/shared/db';
import { seed } from '@pv/shared';
import { runTool } from '../../src/mcp-registry.js';
import { processCase } from '../../src/workflow.js';

// Force deterministic offline execution.
process.env.PV_LLM_MODE = 'mock';
process.env.PV_EMBED_MODE = 'mock';

const WORKFLOW_AGENTS = [
  'intake',
  'validation',
  'medical-coding',
  'duplicate-detection',
  'seriousness',
  'signal-detection',
  'regulatory-reporting',
  'notification',
];

interface Check {
  name: string;
  pass: boolean;
  detail: string;
}

async function resetDb(): Promise<void> {
  const url = process.env.DATABASE_URL ?? '';
  if (/prod|production/i.test(url) && process.env.ALLOW_DB_RESET !== 'yes') {
    throw new Error('Refusing to reset a production-looking DATABASE_URL.');
  }
  const pool = getPool();
  await pool.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await runSqlFile('infra/db/schema.sql');
  await runSqlFile('infra/db/seed.sql');
}

async function main(): Promise<void> {
  const checks: Check[] = [];
  const caseRows: string[] = [];
  const agentTally: Record<string, { ok: number; err: number }> = {};

  console.log('e2e: resetting database + seeding 10 cases…');
  await resetDb();

  // Process each case (order matters: dependents after their earlier cases).
  const results = new Map<string, Awaited<ReturnType<typeof processCase>>>();
  for (const sc of seed.SEED_CASES) {
    const res = await processCase(sc.id);
    results.set(sc.id, res);
    for (const step of res.steps) {
      const t = (agentTally[step.agent] ??= { ok: 0, err: 0 });
      if (step.state === 'completed') t.ok++;
      else t.err++;
    }
  }

  // Per-case assertions.
  for (const sc of seed.SEED_CASES) {
    const res = results.get(sc.id)!;
    const terminal = ['closed', 'input_required', 'failed'].includes(res.finalStatus);
    const reachedClosed = res.finalStatus === 'closed';

    // steps present in audit log
    const audit = await runTool<Array<{ agent_name: string }>>('get_agent_task_log', {
      case_id: sc.id,
    });
    const agentsSeen = new Set(audit.map((a) => a.agent_name.replace(/ \(.*\)$/, '')));
    const stepsPresent = WORKFLOW_AGENTS.every((a) => agentsSeen.has(a));

    // seriousness
    const ser = await runTool<{ severity: string } | null>('get_seriousness_assessment', {
      case_id: sc.id,
    });
    const seriousnessOk = ser?.severity === sc.expectedSeverity;

    // report validity
    const report = await runTool<{ validation?: { valid?: boolean } } | null>(
      'get_regulatory_report',
      { case_id: sc.id },
    );
    const reportValid = report?.validation?.valid === true;

    const casePass = reachedClosed && stepsPresent && seriousnessOk && reportValid;
    caseRows.push(
      `| ${sc.id.slice(0, 8)} | ${sc.channel} | ${res.finalStatus} | ${sc.expectedSeverity} / ${ser?.severity ?? '—'} | ${stepsPresent ? '✅' : '❌'} | ${reportValid ? '✅' : '❌'} | ${casePass ? '✅ PASS' : '❌ FAIL'} |`,
    );

    checks.push({ name: `case ${sc.id.slice(0, 8)} terminal status`, pass: terminal, detail: res.finalStatus });
    checks.push({ name: `case ${sc.id.slice(0, 8)} all steps logged`, pass: stepsPresent, detail: [...agentsSeen].join(',') });
    checks.push({ name: `case ${sc.id.slice(0, 8)} seriousness`, pass: seriousnessOk, detail: `${ser?.severity} (exp ${sc.expectedSeverity})` });
    checks.push({ name: `case ${sc.id.slice(0, 8)} report valid`, pass: reportValid, detail: String(reportValid) });
  }

  // Global: duplicate pair detected.
  const [dupA, dupB] = seed.EXPECTED_DUPLICATE_PAIR;
  const dupLinks = await runTool<Array<{ case_id_a: string; case_id_b: string; status: string }>>(
    'get_duplicate_links',
    { case_id: dupB },
  );
  const dupDetected = dupLinks.some(
    (l) =>
      [l.case_id_a, l.case_id_b].includes(dupA) &&
      [l.case_id_a, l.case_id_b].includes(dupB) &&
      ['confirmed', 'likely'].includes(l.status),
  );
  checks.push({
    name: 'duplicate pair detected (c2 ↔ c6)',
    pass: dupDetected,
    detail: `${dupLinks.length} link(s) on c6`,
  });

  // Global: signal detected.
  const signals = await runTool<Array<{ drug: string | null; event: string | null; related_case_ids: string[] }>>(
    'list_safety_signals',
    { limit: 200 },
  );
  const signalDetected = signals.some(
    (s) =>
      (s.drug ?? '').toLowerCase().includes(seed.EXPECTED_SIGNAL.drug.toLowerCase()) &&
      (s.event ?? '').toLowerCase().includes('pancreatitis'),
  );
  checks.push({
    name: 'safety signal detected (semaglutide / acute pancreatitis)',
    pass: signalDetected,
    detail: `${signals.length} signal(s)`,
  });

  // Build markdown report.
  const allPass = checks.every((c) => c.pass);
  const md = [
    `# E2E test report`,
    ``,
    `**Result: ${allPass ? '✅ PASS' : '❌ FAIL'}** — ${checks.filter((c) => c.pass).length}/${checks.length} checks passed. (LLM mode: mock)`,
    ``,
    `## Per-case`,
    ``,
    `| Case | Channel | Final status | Severity exp/act | Steps logged | Report valid | Result |`,
    `| --- | --- | --- | --- | --- | --- | --- |`,
    ...caseRows,
    ``,
    `## Per-agent invocations`,
    ``,
    `| Agent | ok | error |`,
    `| --- | --- | --- |`,
    ...WORKFLOW_AGENTS.map((a) => `| ${a} | ${agentTally[a]?.ok ?? 0} | ${agentTally[a]?.err ?? 0} |`),
    ``,
    `## Global checks`,
    ``,
    `| Check | Result | Detail |`,
    `| --- | --- | --- |`,
    ...checks
      .filter((c) => c.name.includes('detected'))
      .map((c) => `| ${c.name} | ${c.pass ? '✅' : '❌'} | ${c.detail} |`),
    ``,
    `## Failed checks`,
    ``,
    ...(checks.filter((c) => !c.pass).length
      ? checks.filter((c) => !c.pass).map((c) => `- ❌ ${c.name} — ${c.detail}`)
      : ['- none 🎉']),
    ``,
  ].join('\n');

  const outPath = resolve(dirname(fileURLToPath(import.meta.url)), 'report.md');
  await writeFile(outPath, md, 'utf8');
  console.log(`\n${md}\n`);
  console.log(`Report written to ${outPath}`);

  await closeDb();
  if (!allPass) process.exitCode = 1;
}

main().catch((err) => {
  console.error('e2e harness failed:', err);
  process.exit(1);
});
