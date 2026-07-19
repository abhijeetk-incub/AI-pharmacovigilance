/**
 * Row -> snake_case DTO mappers. Keeps the pv-database tool API consistent with
 * the shared Zod types (which use snake_case ICSR field names).
 */
import type { schema } from '@pv/shared/db';

type CaseRow = typeof schema.aeCases.$inferSelect;
type FieldsRow = typeof schema.aeCaseFields.$inferSelect;
type ReportRow = typeof schema.regulatoryReports.$inferSelect;
type CodeRow = typeof schema.medicalCodes.$inferSelect;

export function mapCase(row: CaseRow) {
  return {
    id: row.id,
    source_channel: row.sourceChannel,
    raw_input: row.rawInput,
    structured_payload: row.structuredPayload,
    status: row.status,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

export function mapFields(row: FieldsRow) {
  return {
    case_id: row.caseId,
    patient_initials: row.patientInitials,
    patient_age: row.patientAge,
    patient_age_unit: row.patientAgeUnit,
    patient_sex: row.patientSex,
    patient_weight_kg: row.patientWeightKg == null ? null : Number(row.patientWeightKg),
    reporter_name: row.reporterName,
    reporter_type: row.reporterType,
    reporter_email: row.reporterEmail,
    reporter_phone: row.reporterPhone,
    suspect_drug: row.suspectDrug,
    drug_indication: row.drugIndication,
    drug_dose: row.drugDose,
    drug_route: row.drugRoute,
    event_description: row.eventDescription,
    event_onset_date: row.eventOnsetDate,
    event_outcome: row.eventOutcome,
    concomitant_meds: row.concomitantMeds,
    additional_drugs: row.additionalDrugs,
    additional_events: row.additionalEvents,
    narrative: row.narrative,
  };
}

export function mapReport(row: ReportRow) {
  return {
    id: row.id,
    case_id: row.caseId,
    report_type: row.reportType,
    draft_payload: row.draftPayload,
    citations: row.citations,
    validation: row.validation,
    status: row.status,
    reviewed_by: row.reviewedBy,
    review_notes: row.reviewNotes,
    generated_at: row.generatedAt,
    updated_at: row.updatedAt,
  };
}

export function mapCode(row: CodeRow) {
  return {
    id: row.id,
    case_id: row.caseId,
    source_text: row.sourceText,
    meddra_term: row.meddraTerm,
    meddra_code: row.meddraCode,
    who_dd_code: row.whoDdCode,
    coded_by_agent: row.codedByAgent,
    confidence: row.confidence == null ? null : Number(row.confidence),
    needs_review: row.needsReview,
    rationale: row.rationale,
  };
}
