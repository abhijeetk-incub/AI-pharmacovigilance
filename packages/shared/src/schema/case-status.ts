import { z } from 'zod';

/** Source channels an AE report can arrive through. */
export const SOURCE_CHANNELS = ['email', 'portal', 'voice', 'pdf', 'chat'] as const;
export const SourceChannelSchema = z.enum(SOURCE_CHANNELS);
export type SourceChannel = (typeof SOURCE_CHANNELS)[number];

/** Full case status set (mirrors the ae_case_status enum in schema.sql). */
export const CASE_STATUSES = [
  'intake',
  'validating',
  'input_required',
  'coding',
  'duplicate_check',
  'seriousness',
  'signal_review',
  'reporting',
  'notified',
  'closed',
  'failed',
] as const;
export const CaseStatusSchema = z.enum(CASE_STATUSES);
export type CaseStatus = (typeof CASE_STATUSES)[number];

/** Terminal states — the workflow stops here. */
export const TERMINAL_STATUSES: readonly CaseStatus[] = ['closed', 'failed', 'input_required'];

export function isTerminal(status: CaseStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/**
 * Allowed transitions. The happy path is a straight chain; `input_required`
 * and `failed` are off-ramps reachable from most working states.
 */
export const STATUS_TRANSITIONS: Record<CaseStatus, readonly CaseStatus[]> = {
  intake: ['validating', 'failed'],
  validating: ['coding', 'input_required', 'failed'],
  input_required: ['validating', 'closed'], // resumes when a follow-up arrives
  coding: ['duplicate_check', 'failed'],
  duplicate_check: ['seriousness', 'closed', 'failed'], // closed if confirmed duplicate
  seriousness: ['signal_review', 'failed'],
  signal_review: ['reporting', 'failed'],
  reporting: ['notified', 'failed'],
  notified: ['closed', 'failed'],
  closed: [],
  failed: ['intake'], // manual replay
};

export function canTransition(from: CaseStatus, to: CaseStatus): boolean {
  return STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

/** The canonical happy-path order, used by the orchestrator workflow. */
export const HAPPY_PATH: readonly CaseStatus[] = [
  'intake',
  'validating',
  'coding',
  'duplicate_check',
  'seriousness',
  'signal_review',
  'reporting',
  'notified',
  'closed',
];
