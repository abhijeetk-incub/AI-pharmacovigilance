import { z } from 'zod';

/**
 * Agent task schema — the unit of work delegated from the orchestrator to a
 * sub-agent (in-process or over A2A), and the shape written to agent_task_log.
 */

export const ToolCallSchema = z.object({
  tool: z.string(),
  server: z.string().optional(),
  input_summary: z.string().optional(), // PHI-redacted
  ok: z.boolean().default(true),
  latency_ms: z.number().optional(),
});
export type ToolCall = z.infer<typeof ToolCallSchema>;

/** A task handed to a sub-agent. */
export const AgentTaskSchema = z.object({
  task_id: z.string(),
  agent: z.string(),
  case_id: z.string().uuid(),
  /** Free-form instruction / context for the agent (already de-identified where required). */
  input: z.record(z.unknown()).default({}),
});
export type AgentTask = z.infer<typeof AgentTaskSchema>;

export const AgentTaskStateSchema = z.enum([
  'submitted',
  'working',
  'input_required',
  'completed',
  'failed',
]);
export type AgentTaskState = z.infer<typeof AgentTaskStateSchema>;

/** The result an agent returns. */
export const AgentResultSchema = z.object({
  task_id: z.string(),
  agent: z.string(),
  case_id: z.string().uuid(),
  state: AgentTaskStateSchema,
  model_used: z.string().nullable().default(null),
  output: z.record(z.unknown()).default({}),
  output_summary: z.string().default(''),
  tool_calls: z.array(ToolCallSchema).default([]),
  latency_ms: z.number().default(0),
  error: z.string().nullable().default(null),
});
export type AgentResult = z.infer<typeof AgentResultSchema>;

/** Row shape for the agent_task_log audit trail. */
export const AgentTaskLogEntrySchema = z.object({
  case_id: z.string().uuid().nullable(),
  agent_name: z.string(),
  model_used: z.string().nullable(),
  input_summary: z.string().nullable(),
  output_summary: z.string().nullable(),
  tool_calls: z.array(ToolCallSchema).default([]),
  status: z.enum(['ok', 'error']).default('ok'),
  error: z.string().nullable().default(null),
  latency_ms: z.number().int().nullable(),
});
export type AgentTaskLogEntry = z.infer<typeof AgentTaskLogEntrySchema>;
