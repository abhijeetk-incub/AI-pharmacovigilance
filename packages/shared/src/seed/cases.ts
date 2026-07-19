import type { Severity } from '../types.js';
import type { SourceChannel } from '../schema/case-status.js';

/**
 * Metadata about the 10 seed cases (see infra/db/seed.sql). Used by the Phase 8
 * e2e suite to assert expected outcomes. The seed is deliberately constructed so
 * that a duplicate pair and a safety signal are guaranteed to be detectable.
 */
export interface SeedCaseMeta {
  id: string;
  channel: SourceChannel;
  drug: string;
  event: string;
  expectedSeverity: Severity;
  note?: string;
}

export const SEED_CASE_IDS = {
  c1: '11111111-1111-4111-8111-111111111111',
  c2: '22222222-2222-4222-8222-222222222222',
  c3: '33333333-3333-4333-8333-333333333333',
  c4: '44444444-4444-4444-8444-444444444444',
  c5: '55555555-5555-4555-8555-555555555555',
  c6: '66666666-6666-4666-8666-666666666666',
  c7: '77777777-7777-4777-8777-777777777777',
  c8: '88888888-8888-4888-8888-888888888888',
  c9: '99999999-9999-4999-8999-999999999999',
  c10: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
} as const;

export const SEED_CASES: SeedCaseMeta[] = [
  { id: SEED_CASE_IDS.c1, channel: 'email', drug: 'Diltiazem', event: 'hypotension', expectedSeverity: 'serious' },
  { id: SEED_CASE_IDS.c2, channel: 'portal', drug: 'Metformin', event: 'lactic acidosis', expectedSeverity: 'serious', note: 'duplicate of c6' },
  { id: SEED_CASE_IDS.c3, channel: 'voice', drug: 'Atorvastatin', event: 'myalgia', expectedSeverity: 'non_serious' },
  { id: SEED_CASE_IDS.c4, channel: 'pdf', drug: 'Warfarin', event: 'gastrointestinal haemorrhage', expectedSeverity: 'serious' },
  { id: SEED_CASE_IDS.c5, channel: 'chat', drug: 'Lisinopril', event: 'angioedema', expectedSeverity: 'serious' },
  { id: SEED_CASE_IDS.c6, channel: 'email', drug: 'Metformin', event: 'lactic acidosis', expectedSeverity: 'serious', note: 'duplicate of c2' },
  { id: SEED_CASE_IDS.c7, channel: 'portal', drug: 'Semaglutide', event: 'nausea', expectedSeverity: 'non_serious' },
  { id: SEED_CASE_IDS.c8, channel: 'email', drug: 'Semaglutide', event: 'acute pancreatitis', expectedSeverity: 'serious', note: 'signal cluster' },
  { id: SEED_CASE_IDS.c9, channel: 'voice', drug: 'Semaglutide', event: 'acute pancreatitis', expectedSeverity: 'serious', note: 'signal cluster' },
  { id: SEED_CASE_IDS.c10, channel: 'pdf', drug: 'Semaglutide', event: 'acute pancreatitis', expectedSeverity: 'serious', note: 'signal cluster' },
];

/** The duplicate pair the e2e suite must detect. */
export const EXPECTED_DUPLICATE_PAIR: [string, string] = [SEED_CASE_IDS.c2, SEED_CASE_IDS.c6];

/** The signal the e2e suite must detect: Semaglutide / acute pancreatitis across c8,c9,c10. */
export const EXPECTED_SIGNAL = {
  drug: 'Semaglutide',
  event: 'acute pancreatitis',
  caseIds: [SEED_CASE_IDS.c8, SEED_CASE_IDS.c9, SEED_CASE_IDS.c10],
};
