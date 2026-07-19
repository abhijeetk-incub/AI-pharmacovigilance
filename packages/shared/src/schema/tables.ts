/**
 * Drizzle table models. These MIRROR infra/db/schema.sql (the source of truth).
 * If you change one, change the other. The pv-database MCP server uses these
 * for type-safe, parameterized queries — no raw SQL string interpolation.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';

export const sourceChannelEnum = pgEnum('ae_source_channel', [
  'email',
  'portal',
  'voice',
  'pdf',
  'chat',
]);

export const caseStatusEnum = pgEnum('ae_case_status', [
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
]);

export const duplicateStatusEnum = pgEnum('duplicate_link_status', [
  'confirmed',
  'likely',
  'rejected',
  'pending_review',
]);

export const severityEnum = pgEnum('seriousness_severity', ['non_serious', 'serious', 'fatal']);

export const reportStatusEnum = pgEnum('report_status', [
  'draft',
  'validation_failed',
  'pending_review',
  'approved',
  'rejected',
  'submitted',
]);

export const aeCases = pgTable('ae_cases', {
  id: uuid('id').primaryKey().defaultRandom(),
  sourceChannel: sourceChannelEnum('source_channel').notNull(),
  rawInput: text('raw_input').notNull(),
  structuredPayload: jsonb('structured_payload').notNull().default({}),
  status: caseStatusEnum('status').notNull().default('intake'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const aeCaseFields = pgTable('ae_case_fields', {
  id: uuid('id').primaryKey().defaultRandom(),
  caseId: uuid('case_id')
    .notNull()
    .unique()
    .references(() => aeCases.id, { onDelete: 'cascade' }),
  patientInitials: text('patient_initials'),
  patientAge: integer('patient_age'),
  patientAgeUnit: text('patient_age_unit'),
  patientSex: text('patient_sex'),
  patientWeightKg: numeric('patient_weight_kg'),
  reporterName: text('reporter_name'),
  reporterType: text('reporter_type'),
  reporterEmail: text('reporter_email'),
  reporterPhone: text('reporter_phone'),
  suspectDrug: text('suspect_drug'),
  drugIndication: text('drug_indication'),
  drugDose: text('drug_dose'),
  drugRoute: text('drug_route'),
  eventDescription: text('event_description'),
  eventOnsetDate: date('event_onset_date'),
  eventOutcome: text('event_outcome'),
  concomitantMeds: jsonb('concomitant_meds').notNull().default([]),
  additionalDrugs: jsonb('additional_drugs').notNull().default([]),
  additionalEvents: jsonb('additional_events').notNull().default([]),
  narrative: text('narrative'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const medicalCodes = pgTable('medical_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => aeCases.id, { onDelete: 'cascade' }),
  sourceText: text('source_text'),
  meddraTerm: text('meddra_term'),
  meddraCode: text('meddra_code'),
  whoDdCode: text('who_dd_code'),
  codedByAgent: text('coded_by_agent').notNull(),
  confidence: numeric('confidence'),
  needsReview: boolean('needs_review').notNull().default(false),
  rationale: text('rationale'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const duplicateLinks = pgTable('duplicate_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  caseIdA: uuid('case_id_a')
    .notNull()
    .references(() => aeCases.id, { onDelete: 'cascade' }),
  caseIdB: uuid('case_id_b')
    .notNull()
    .references(() => aeCases.id, { onDelete: 'cascade' }),
  similarityScore: numeric('similarity_score').notNull(),
  status: duplicateStatusEnum('status').notNull().default('pending_review'),
  rationale: text('rationale'),
  detectedBy: text('detected_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const seriousnessAssessments = pgTable('seriousness_assessments', {
  id: uuid('id').primaryKey().defaultRandom(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => aeCases.id, { onDelete: 'cascade' }),
  severity: severityEnum('severity').notNull(),
  priority: text('priority'),
  seriousnessCriteria: jsonb('seriousness_criteria').notNull().default({}),
  assessedBy: text('assessed_by').notNull(),
  rationale: text('rationale').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const safetySignals = pgTable('safety_signals', {
  id: uuid('id').primaryKey().defaultRandom(),
  description: text('description').notNull(),
  drug: text('drug'),
  event: text('event'),
  relatedCaseIds: uuid('related_case_ids')
    .array()
    .notNull()
    .default(sql`'{}'`),
  confidence: numeric('confidence'),
  detectedBy: text('detected_by'),
  detectedAt: timestamp('detected_at', { withTimezone: true }).notNull().defaultNow(),
});

export const regulatoryReports = pgTable('regulatory_reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => aeCases.id, { onDelete: 'cascade' }),
  reportType: text('report_type').notNull(),
  draftPayload: jsonb('draft_payload').notNull().default({}),
  citations: jsonb('citations').notNull().default([]),
  validation: jsonb('validation').notNull().default({}),
  status: reportStatusEnum('status').notNull().default('draft'),
  reviewedBy: text('reviewed_by'),
  reviewNotes: text('review_notes'),
  generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const agentTaskLog = pgTable('agent_task_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  caseId: uuid('case_id').references(() => aeCases.id, { onDelete: 'cascade' }),
  agentName: text('agent_name').notNull(),
  modelUsed: text('model_used'),
  inputSummary: text('input_summary'),
  outputSummary: text('output_summary'),
  toolCalls: jsonb('tool_calls').notNull().default([]),
  status: text('status').notNull().default('ok'),
  error: text('error'),
  latencyMs: integer('latency_ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const caseEmbeddings = pgTable('case_embeddings', {
  caseId: uuid('case_id')
    .primaryKey()
    .references(() => aeCases.id, { onDelete: 'cascade' }),
  embedding: vector('embedding', { dimensions: 1024 }).notNull(),
  modelName: text('model_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const meddraTerms = pgTable('meddra_terms', {
  id: uuid('id').primaryKey().defaultRandom(),
  preferredTerm: text('preferred_term').notNull(),
  meddraCode: text('meddra_code').notNull(),
  soc: text('soc'),
  synonyms: text('synonyms')
    .array()
    .notNull()
    .default(sql`'{}'`),
});

export const whoDdDrugs = pgTable('who_dd_drugs', {
  id: uuid('id').primaryKey().defaultRandom(),
  drugName: text('drug_name').notNull(),
  whoDdCode: text('who_dd_code').notNull(),
  atcCode: text('atc_code'),
  synonyms: text('synonyms')
    .array()
    .notNull()
    .default(sql`'{}'`),
});
