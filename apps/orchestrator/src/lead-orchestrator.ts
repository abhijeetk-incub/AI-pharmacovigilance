/**
 * Claude Agent SDK lead-orchestrator (opt-in path).
 *
 * This realizes the spec's "Claude Agent SDK orchestrator that plans the case
 * and delegates to sub-agents via the SDK's Task tool" using
 * `@anthropic-ai/claude-agent-sdk`. It registers the six MCP servers and defines
 * the eight sub-agents; the lead agent plans and delegates.
 *
 * NOTE: the verified, deterministic entrypoint for the pipeline is
 * `processCase()` in workflow.ts (used by the CLI, queues, and e2e). This SDK
 * path requires ANTHROPIC_API_KEY and the Agent SDK installed, and is selected
 * with ORCHESTRATION_MODE=agent-sdk. Both paths drive the same MCP tools and the
 * same status lifecycle.
 */
import { AGENT_MODELS, type AgentName } from '@pv/shared';
import { AGENTS, WORKFLOW_ORDER } from './agents/index.js';
import { stdioMcpConfigs, toolServer } from './mcp-registry.js';

/** Map a bare MCP tool name to the Agent SDK's `mcp__<server>__<tool>` form. */
function sdkToolName(bare: string): string {
  const server = toolServer(bare);
  return server ? `mcp__${server}__${bare}` : bare;
}

function sdkAgentDefinitions() {
  const defs: Record<string, { description: string; prompt: string; tools: string[]; model: string }> =
    {};
  for (const name of WORKFLOW_ORDER) {
    const a = AGENTS[name];
    defs[name] = {
      description: a.description,
      prompt: a.systemPrompt,
      tools: a.allowedTools.map(sdkToolName),
      model: a.model,
    };
  }
  return defs;
}

const LEAD_PROMPT = (caseId: string) => `You are the lead pharmacovigilance orchestrator.
Process case ${caseId} through the full lifecycle by DELEGATING each step to the
appropriate sub-agent using the Task tool, in this order:

  1. intake
  2. validation  (if it reports missing mandatory fields, set status input_required and STOP)
  3. medical-coding AND duplicate-detection (these may run together)
  4. seriousness
  5. signal-detection
  6. regulatory-reporting
  7. notification

Before/after each step, update the case status via the update_case_status tool
(validating → coding → duplicate_check → seriousness → signal_review → reporting →
notified → closed). Never auto-submit a regulatory report — drafts are for human
review only. Report a concise summary at the end.`;

export interface LeadRunResult {
  caseId: string;
  transcript: string;
}

export async function runLeadOrchestrator(caseId: string): Promise<LeadRunResult> {
  // Imported lazily so the deterministic path never requires the Agent SDK.
  const mod = (await import('@anthropic-ai/claude-agent-sdk')) as {
    query: (args: {
      prompt: string;
      options?: Record<string, unknown>;
    }) => AsyncIterable<{ type?: string; result?: string; [k: string]: unknown }>;
  };

  const stream = mod.query({
    prompt: LEAD_PROMPT(caseId),
    options: {
      model: AGENT_MODELS.orchestrator,
      systemPrompt:
        'You coordinate a pharmacovigilance case pipeline. Delegate to sub-agents; do not do their work yourself.',
      permissionMode: 'bypassPermissions',
      mcpServers: stdioMcpConfigs(),
      agents: sdkAgentDefinitions(),
      allowedTools: ['Task', sdkToolName('update_case_status'), sdkToolName('get_case')],
    },
  });

  let transcript = '';
  for await (const message of stream) {
    if (typeof message.result === 'string') transcript += message.result;
    else if (message.type === 'assistant' && typeof message.text === 'string') {
      transcript += message.text as string;
    }
  }
  return { caseId, transcript };
}

export const _sdkAgentNames: AgentName[] = [...WORKFLOW_ORDER];
