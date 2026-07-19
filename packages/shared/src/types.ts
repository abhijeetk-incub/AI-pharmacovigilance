import { z } from 'zod';
import { CaseStatusSchema, SourceChannelSchema } from './schema/case-status.js';

// --------------------------------------------------------------- AE case ----

export const AeCaseSchema = z.object({
  id: z.string().uuid(),
  source_channel: SourceChannelSchema,
  raw_input: z.string(),
  structured_payload: z.record(z.unknown()).default({}),
  status: CaseStatusSchema,
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});
export type AeCase = z.infer<typeof AeCaseSchema>;

// ------------------------------------------------------- ICSR case fields ----

export const PatientSexSchema = z.enum(['male', 'female', 'other', 'unknown']);
export const ReporterTypeSchema = z.enum(['physician', 'pharmacist', 'consumer', 'other']);
export const EventOutcomeSchema = z.enum([
  'recovered',
  'recovering',
  'not_recovered',
  'fatal',
  'unknown',
]);

/**
 * Normalized ICSR-style fields. This is the shape the Intake Agent produces and
 * writes back via the pv-database MCP tool. Fields it cannot find are `null`
 * (never guessed).
 */
export const AeCaseFieldsSchema = z.object({
  case_id: z.string().uuid(),

  patient_initials: z.string().nullable().default(null),
  patient_age: z.number().int().nullable().default(null),
  patient_age_unit: z.enum(['years', 'months', 'days']).nullable().default(null),
  patient_sex: PatientSexSchema.nullable().default(null),
  patient_weight_kg: z.number().nullable().default(null),

  reporter_name: z.string().nullable().default(null),
  reporter_type: ReporterTypeSchema.nullable().default(null),
  reporter_email: z.string().nullable().default(null),
  reporter_phone: z.string().nullable().default(null),

  suspect_drug: z.string().nullable().default(null),
  drug_indication: z.string().nullable().default(null),
  drug_dose: z.string().nullable().default(null),
  drug_route: z.string().nullable().default(null),

  event_description: z.string().nullable().default(null),
  event_onset_date: z.string().nullable().default(null), // ISO date
  event_outcome: EventOutcomeSchema.nullable().default(null),

  concomitant_meds: z.array(z.string()).default([]),
  additional_drugs: z.array(z.string()).default([]),
  additional_events: z.array(z.string()).default([]),
  narrative: z.string().nullable().default(null),
});
export type AeCaseFields = z.infer<typeof AeCaseFieldsSchema>;

/** The four mandatory ICSR elements required for a valid report. */
export const MANDATORY_ICSR = [
  'identifiable_patient',
  'identifiable_reporter',
  'suspect_drug',
  'adverse_event',
] as const;
export type MandatoryIcsrElement = (typeof MANDATORY_ICSR)[number];

// -------------------------------------------------------- medical coding ----

export const MedicalCodeSchema = z.object({
  source_text: z.string(),
  meddra_term: z.string().nullable().default(null),
  meddra_code: z.string().nullable().default(null),
  who_dd_code: z.string().nullable().default(null),
  confidence: z.number().min(0).max(1),
  needs_review: z.boolean().default(false),
  rationale: z.string().nullable().default(null),
});
export type MedicalCode = z.infer<typeof MedicalCodeSchema>;

// ----------------------------------------------------------- duplicates ------

export const DuplicateLinkStatusSchema = z.enum([
  'confirmed',
  'likely',
  'rejected',
  'pending_review',
]);
export type DuplicateLinkStatus = z.infer<typeof DuplicateLinkStatusSchema>;

export const DuplicateLinkSchema = z.object({
  case_id_a: z.string().uuid(),
  case_id_b: z.string().uuid(),
  similarity_score: z.number().min(0).max(1),
  status: DuplicateLinkStatusSchema,
  rationale: z.string().nullable().default(null),
});
export type DuplicateLink = z.infer<typeof DuplicateLinkSchema>;

// --------------------------------------------------------- seriousness -------

export const SeriousnessCriteriaSchema = z.object({
  death: z.boolean(),
  life_threatening: z.boolean(),
  hospitalization: z.boolean(),
  disability: z.boolean(),
  congenital_anomaly: z.boolean(),
  other_medically_important: z.boolean(),
});
export type SeriousnessCriteria = z.infer<typeof SeriousnessCriteriaSchema>;

export const SeveritySchema = z.enum(['non_serious', 'serious', 'fatal']);
export type Severity = z.infer<typeof SeveritySchema>;

export const SeriousnessAssessmentSchema = z.object({
  case_id: z.string().uuid(),
  severity: SeveritySchema,
  priority: z.enum(['expedited', 'routine']),
  seriousness_criteria: SeriousnessCriteriaSchema,
  rationale: z.string(),
});
export type SeriousnessAssessment = z.infer<typeof SeriousnessAssessmentSchema>;

// -------------------------------------------------------- safety signals -----

export const SafetySignalSchema = z.object({
  description: z.string(),
  drug: z.string().nullable().default(null),
  event: z.string().nullable().default(null),
  related_case_ids: z.array(z.string().uuid()).default([]),
  confidence: z.number().min(0).max(1),
});
export type SafetySignal = z.infer<typeof SafetySignalSchema>;

// ------------------------------------------------------ regulatory report ----

export const CitationSchema = z.object({
  claim: z.string(),
  source_field: z.string(), // e.g. "ae_case_fields.event_description" or "document:<id>"
  quote: z.string().nullable().default(null),
});
export type Citation = z.infer<typeof CitationSchema>;

export const ReportStatusSchema = z.enum([
  'draft',
  'validation_failed',
  'pending_review',
  'approved',
  'rejected',
  'submitted',
]);
export type ReportStatus = z.infer<typeof ReportStatusSchema>;

/** Minimal E2B(R3)-aligned draft payload. Real E2B(R3) has far more fields; this
 *  captures the required subset the regulatory-gateway validates against. */
export const E2bDraftSchema = z.object({
  safetyreport_id: z.string(),
  report_type: z.literal('e2b_r3').default('e2b_r3'),
  primary_source_country: z.string().nullable().default(null),
  reporter_qualification: z.string().nullable().default(null),
  patient: z.object({
    initials: z.string().nullable().default(null),
    age: z.number().nullable().default(null),
    age_unit: z.string().nullable().default(null),
    sex: z.string().nullable().default(null),
  }),
  suspect_drug: z.object({
    name: z.string().nullable().default(null),
    who_dd_code: z.string().nullable().default(null),
    indication: z.string().nullable().default(null),
    dose: z.string().nullable().default(null),
  }),
  reaction: z.object({
    meddra_pt: z.string().nullable().default(null),
    meddra_code: z.string().nullable().default(null),
    onset_date: z.string().nullable().default(null),
    outcome: z.string().nullable().default(null),
    seriousness: z.object({
      serious: z.boolean(),
      criteria: SeriousnessCriteriaSchema.partial().default({}),
    }),
  }),
  narrative: z.string(),
});
export type E2bDraft = z.infer<typeof E2bDraftSchema>;
