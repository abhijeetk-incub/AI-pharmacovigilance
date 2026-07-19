import type { AgentName, CaseStatus, ModelId, ToolCall } from '@pv/shared';

/** Context handed to every sub-agent's run(). Tools are dispatched in-process. */
export interface AgentContext {
  caseId: string;
  /** Free-form input/context passed from the orchestrator (already de-identified where required). */
  input: Record<string, unknown>;
  /**
   * Call an MCP tool by name (in-process dispatch). Records a ToolCall entry for
   * the audit trail automatically.
   */
  tool<T = unknown>(name: string, input: unknown): Promise<T>;
  /** Accumulated tool calls (for agent_task_log). Managed by the runner. */
  readonly toolCalls: ToolCall[];
}

/** Result an agent returns to the workflow. */
export interface AgentOutcome {
  ok: boolean;
  /** Structured output (persisted decisions, ids, flags). */
  output: Record<string, unknown>;
  /** Short human summary (redacted before logging). */
  summary: string;
  modelUsed?: string | null;
  /**
   * If set, overrides the workflow's default next status for this step
   * (e.g. 'input_required' from validation, 'closed' for a confirmed duplicate).
   */
  nextStatus?: CaseStatus;
  /** If true, the workflow stops after this agent (off-ramp). */
  stop?: boolean;
  error?: string;
}

export interface AgentDefinition {
  name: AgentName;
  model: ModelId;
  description: string;
  systemPrompt: string;
  /** MCP tools this agent is permitted to use (least privilege). */
  allowedTools: string[];
  run(ctx: AgentContext): Promise<AgentOutcome>;
}
