import { auditSummary, type AgentResult, type CaseStatus, type ToolCall } from '@pv/shared';
import { runTool } from '../mcp-registry.js';
import { recordToolCall, runAgentSpan } from '../observability/index.js';
import type { AgentContext, AgentDefinition } from './types.js';

/** Runner result = the audited AgentResult plus workflow-control fields. */
export interface AgentRunResult extends AgentResult {
  nextStatus?: CaseStatus;
  stop?: boolean;
}

/**
 * Run a sub-agent with least-privilege tool access, tool-call auditing, latency
 * measurement, and a guaranteed write to agent_task_log. Every sub-agent
 * invocation flows through here so the audit trail is complete (Phase 3 req).
 */
export async function runAgent(
  def: AgentDefinition,
  caseId: string,
  input: Record<string, unknown> = {},
): Promise<AgentRunResult> {
  const started = Date.now();
  const toolCalls: ToolCall[] = [];
  const taskId = `${def.name}:${caseId}:${started}`;

  const ctx: AgentContext = {
    caseId,
    input,
    toolCalls,
    async tool<T>(name: string, toolInput: unknown): Promise<T> {
      if (!def.allowedTools.includes(name)) {
        throw new Error(`agent "${def.name}" is not permitted to use tool "${name}"`);
      }
      const t0 = Date.now();
      try {
        const result = await runTool<T>(name, toolInput);
        const latencyMs = Date.now() - t0;
        toolCalls.push({ tool: name, input_summary: auditSummary(toolInput, 200), ok: true, latency_ms: latencyMs });
        recordToolCall(name, true, latencyMs);
        return result;
      } catch (e) {
        const latencyMs = Date.now() - t0;
        toolCalls.push({ tool: name, input_summary: auditSummary(toolInput, 200), ok: false, latency_ms: latencyMs });
        recordToolCall(name, false, latencyMs);
        throw e;
      }
    },
  };

  let outcome;
  let error: string | null = null;
  try {
    outcome = await runAgentSpan(def.name, () => def.run(ctx));
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
    outcome = { ok: false, output: {}, summary: `error: ${error}`, error };
  }

  const latencyMs = Date.now() - started;
  const status = outcome.ok && !error ? 'ok' : 'error';

  // Audit trail — always written, even on failure.
  await runTool('log_agent_action', {
    case_id: caseId,
    agent_name: def.name,
    model_used: outcome.modelUsed ?? def.model,
    input_summary: auditSummary(input),
    output_summary: auditSummary(outcome.summary),
    tool_calls: toolCalls,
    status,
    error: outcome.error ?? error,
    latency_ms: latencyMs,
  }).catch(() => {
    /* never let audit failure mask the agent result */
  });

  return {
    task_id: taskId,
    agent: def.name,
    case_id: caseId,
    state: status === 'ok' ? 'completed' : 'failed',
    model_used: outcome.modelUsed ?? def.model,
    output: outcome.output,
    output_summary: auditSummary(outcome.summary),
    tool_calls: toolCalls,
    latency_ms: latencyMs,
    error: outcome.error ?? error,
    nextStatus: outcome.nextStatus,
    stop: outcome.stop,
  };
}
