/**
 * Agent routing: run a sub-agent either in-process (default) or by delegating to
 * a remote A2A agent, based on per-agent transport config. The workflow calls
 * runAgentRouted() so swapping in a vendor agent needs no orchestrator changes.
 */
import { auditSummary } from '@pv/shared';
import { getAgentTransport } from '../a2a/config.js';
import { invokeRemoteAgent } from '../a2a/client.js';
import { runTool } from '../mcp-registry.js';
import { runA2ASpan } from '../observability/index.js';
import { AGENTS, type SubAgentName } from './index.js';
import { runAgent, type AgentRunResult } from './runner.js';

export async function runAgentRouted(
  name: SubAgentName,
  caseId: string,
  input: Record<string, unknown> = {},
): Promise<AgentRunResult> {
  const cfg = getAgentTransport(name);
  if (cfg.transport === 'a2a' && cfg.url) {
    const remote = await runA2ASpan(`client:${name}`, () => invokeRemoteAgent(cfg.url!, caseId, input));
    // The remote agent writes its own audit trail; we log the delegation too.
    await runTool('log_agent_action', {
      case_id: caseId,
      agent_name: `${name} (a2a)`,
      model_used: 'remote:a2a',
      input_summary: auditSummary(input),
      output_summary: auditSummary(remote.output),
      tool_calls: [{ tool: 'a2a:message/send', server: cfg.url, ok: remote.state === 'completed' }],
      status: remote.state === 'completed' ? 'ok' : 'error',
      error: remote.error ?? null,
      latency_ms: remote.latencyMs,
    }).catch(() => {});
    return {
      task_id: `${name}:${caseId}:remote`,
      agent: name,
      case_id: caseId,
      state: remote.state,
      model_used: 'remote:a2a',
      output: remote.output,
      output_summary: auditSummary(remote.output),
      tool_calls: [],
      latency_ms: remote.latencyMs,
      error: remote.error ?? null,
    };
  }
  return runAgent(AGENTS[name], caseId, input);
}
