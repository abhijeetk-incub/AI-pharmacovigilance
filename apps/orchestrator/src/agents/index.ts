import type { AgentName } from '@pv/shared';
import { intakeAgent } from '../../agents/intake.js';
import { validationAgent } from '../../agents/validation.js';
import { medicalCodingAgent } from '../../agents/medical-coding.js';
import { duplicateDetectionAgent } from '../../agents/duplicate-detection.js';
import { seriousnessAgent } from '../../agents/seriousness.js';
import { signalDetectionAgent } from '../../agents/signal-detection.js';
import { regulatoryReportingAgent } from '../../agents/regulatory-reporting.js';
import { notificationAgent } from '../../agents/notification.js';
import type { AgentDefinition } from './types.js';

/** All agent names except the lead orchestrator (which has no sub-agent def). */
export type SubAgentName = Exclude<AgentName, 'orchestrator'>;

/** Registry of all sub-agents, keyed by name. */
export const AGENTS: Record<SubAgentName, AgentDefinition> = {
  intake: intakeAgent,
  validation: validationAgent,
  'medical-coding': medicalCodingAgent,
  'duplicate-detection': duplicateDetectionAgent,
  seriousness: seriousnessAgent,
  'signal-detection': signalDetectionAgent,
  'regulatory-reporting': regulatoryReportingAgent,
  notification: notificationAgent,
};

/** The lifecycle order (medical-coding + duplicate-detection run concurrently). */
export const WORKFLOW_ORDER: SubAgentName[] = [
  'intake',
  'validation',
  'medical-coding',
  'duplicate-detection',
  'seriousness',
  'signal-detection',
  'regulatory-reporting',
  'notification',
];

export * from './types.js';
export * from './runner.js';
