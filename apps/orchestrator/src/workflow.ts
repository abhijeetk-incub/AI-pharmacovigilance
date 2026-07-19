/**
 * Deterministic workflow engine — the canonical `processCase(caseId)` entrypoint.
 *
 * Sequence (per CLAUDE.md §2): intake → validation → (medical-coding +
 * duplicate-detection in parallel) → seriousness → signal-detection →
 * regulatory-reporting → notification. Each transition updates ae_cases.status
 * via the pv-database MCP tool, and every sub-agent runs through runAgent() so
 * the agent_task_log audit trail is always written.
 *
 * The synchronous path here is kept alongside the RabbitMQ event-driven pipeline
 * (Phase 6) for local testing/debugging.
 */
import type { CaseStatus } from '@pv/shared';
import { runTool } from './mcp-registry.js';
import { runAgentRouted } from './agents/route.js';
import type { AgentRunResult } from './agents/runner.js';
import { runCaseTrace } from './observability/index.js';

export interface ProcessEvent {
  type: 'status' | 'agent' | 'done' | 'error';
  caseId: string;
  status?: CaseStatus;
  agent?: string;
  state?: string;
  summary?: string;
  latencyMs?: number;
  error?: string;
}

export interface ProcessOptions {
  onEvent?: (e: ProcessEvent) => void;
}

export interface StepSummary {
  agent: string;
  state: string;
  latencyMs: number;
  summary: string;
  modelUsed: string | null;
  error?: string | null;
}

export interface ProcessResult {
  caseId: string;
  finalStatus: CaseStatus;
  steps: StepSummary[];
  error?: string;
}

class StepError extends Error {
  constructor(
    public agent: string,
    message: string,
  ) {
    super(message);
  }
}

export async function processCase(caseId: string, opts: ProcessOptions = {}): Promise<ProcessResult> {
  return runCaseTrace(caseId, 'process-case', () => runPipeline(caseId, opts));
}

async function runPipeline(caseId: string, opts: ProcessOptions): Promise<ProcessResult> {
  const emit = opts.onEvent ?? (() => {});
  const steps: StepSummary[] = [];

  const setStatus = async (status: CaseStatus) => {
    await runTool('update_case_status', { case_id: caseId, status, agent_name: 'orchestrator' });
    emit({ type: 'status', caseId, status });
  };

  const record = (res: AgentRunResult) => {
    steps.push({
      agent: res.agent,
      state: res.state,
      latencyMs: res.latency_ms,
      summary: res.output_summary,
      modelUsed: res.model_used,
      error: res.error,
    });
    emit({
      type: 'agent',
      caseId,
      agent: res.agent,
      state: res.state,
      summary: res.output_summary,
      latencyMs: res.latency_ms,
      error: res.error ?? undefined,
    });
    if (res.state === 'failed') throw new StepError(res.agent, res.error ?? 'agent failed');
  };

  try {
    // 1. Intake (case starts at status 'intake').
    record(await runAgentRouted('intake', caseId));

    // 2. Validation.
    await setStatus('validating');
    const validation = await runAgentRouted('validation', caseId);
    record(validation);
    if (validation.stop || validation.nextStatus === 'input_required') {
      await setStatus('input_required');
      emit({ type: 'done', caseId, status: 'input_required' });
      return { caseId, finalStatus: 'input_required', steps };
    }

    // 3. Medical coding + duplicate detection — IN PARALLEL.
    await setStatus('coding');
    const [coding, dup] = await Promise.all([
      runAgentRouted('medical-coding', caseId),
      runAgentRouted('duplicate-detection', caseId),
    ]);
    record(coding);
    record(dup);
    await setStatus('duplicate_check');

    // 4. Seriousness.
    await setStatus('seriousness');
    record(await runAgentRouted('seriousness', caseId));

    // 5. Signal detection.
    await setStatus('signal_review');
    record(await runAgentRouted('signal-detection', caseId));

    // 6. Regulatory reporting.
    await setStatus('reporting');
    record(await runAgentRouted('regulatory-reporting', caseId));

    // 7. Notification.
    await setStatus('notified');
    record(await runAgentRouted('notification', caseId));

    // 8. Done.
    await setStatus('closed');
    emit({ type: 'done', caseId, status: 'closed' });
    return { caseId, finalStatus: 'closed', steps };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await setStatus('failed').catch(() => {});
    emit({ type: 'error', caseId, status: 'failed', error });
    return { caseId, finalStatus: 'failed', steps, error };
  }
}
