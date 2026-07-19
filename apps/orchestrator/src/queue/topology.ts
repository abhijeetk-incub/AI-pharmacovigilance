/**
 * RabbitMQ topology + the event-driven pipeline definition.
 *
 * Each step consumes a queue, runs one sub-agent, updates the case status, and
 * publishes to the next queue. A failure at any step is routed to the DLQ, where
 * it is logged to agent_task_log and a notification is sent to the PV ops channel.
 *
 * Note: the async pipeline runs medical-coding and duplicate-detection as
 * SEQUENTIAL steps (own queues → clean at-least-once + DLQ semantics). The
 * synchronous processCase() path runs those two in parallel. Both drive the same
 * agents and status lifecycle.
 */
import type { CaseStatus } from '@pv/shared';
import type { SubAgentName } from '../agents/index.js';

export const QUEUES = {
  new_case: 'new_case',
  case_intaken: 'case_intaken',
  case_validated: 'case_validated',
  case_coded: 'case_coded',
  case_deduped: 'case_deduped',
  case_assessed: 'case_assessed',
  case_signal_checked: 'case_signal_checked',
  case_reported: 'case_reported',
} as const;

export const DLQ = 'case_dlq';

export interface PipelineStep {
  /** Queue this step consumes. */
  queue: string;
  /** Sub-agent to run. */
  agent: SubAgentName;
  /** Status set before running the agent. */
  status: CaseStatus;
  /** Queue to publish to on success (null = terminal). */
  next: string | null;
  /** Terminal status set when next === null. */
  terminalStatus?: CaseStatus;
}

/** The ordered pipeline. */
export const PIPELINE: PipelineStep[] = [
  { queue: QUEUES.new_case, agent: 'intake', status: 'intake', next: QUEUES.case_intaken },
  { queue: QUEUES.case_intaken, agent: 'validation', status: 'validating', next: QUEUES.case_validated },
  { queue: QUEUES.case_validated, agent: 'medical-coding', status: 'coding', next: QUEUES.case_coded },
  { queue: QUEUES.case_coded, agent: 'duplicate-detection', status: 'duplicate_check', next: QUEUES.case_deduped },
  { queue: QUEUES.case_deduped, agent: 'seriousness', status: 'seriousness', next: QUEUES.case_assessed },
  { queue: QUEUES.case_assessed, agent: 'signal-detection', status: 'signal_review', next: QUEUES.case_signal_checked },
  { queue: QUEUES.case_signal_checked, agent: 'regulatory-reporting', status: 'reporting', next: QUEUES.case_reported },
  { queue: QUEUES.case_reported, agent: 'notification', status: 'notified', next: null, terminalStatus: 'closed' },
];

export const ALL_QUEUES = [...Object.values(QUEUES), DLQ];

export interface CaseMessage {
  case_id: string;
}

export interface DlqMessage {
  case_id: string;
  step: string;
  agent: string;
  error: string;
  failed_at: string;
}
