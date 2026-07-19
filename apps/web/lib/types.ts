// Minimal shapes mirroring the orchestrator API responses.
export type CaseStatus =
  | 'intake'
  | 'validating'
  | 'input_required'
  | 'coding'
  | 'duplicate_check'
  | 'seriousness'
  | 'signal_review'
  | 'reporting'
  | 'notified'
  | 'closed'
  | 'failed';

export interface CaseFields {
  suspect_drug: string | null;
  event_description: string | null;
  patient_initials: string | null;
  patient_age: number | null;
  patient_sex: string | null;
  reporter_name: string | null;
  reporter_type: string | null;
  event_onset_date: string | null;
  event_outcome: string | null;
  drug_indication: string | null;
  drug_dose: string | null;
  narrative: string | null;
}

export interface AeCase {
  id: string;
  source_channel: string;
  status: CaseStatus;
  created_at: string;
  fields: CaseFields | null;
}

export interface MedicalCode {
  source_text: string | null;
  meddra_term: string | null;
  meddra_code: string | null;
  who_dd_code: string | null;
  confidence: number | null;
  needs_review: boolean;
  rationale: string | null;
}

export interface DuplicateLink {
  case_id_a: string;
  case_id_b: string;
  similarity_score: number;
  status: string;
  rationale: string | null;
}

export interface Seriousness {
  severity: 'non_serious' | 'serious' | 'fatal';
  priority: string | null;
  seriousness_criteria: Record<string, boolean>;
  rationale: string;
}

export interface AuditEntry {
  id: string;
  agent_name: string;
  model_used: string | null;
  input_summary: string | null;
  output_summary: string | null;
  status: string;
  error: string | null;
  latency_ms: number | null;
  created_at: string;
}

export interface Citation {
  claim: string;
  source_field: string;
  quote: string | null;
}

export interface RegulatoryReport {
  id: string;
  case_id: string;
  report_type: string;
  draft_payload: Record<string, unknown> & { narrative?: string };
  citations: Citation[];
  validation: { valid?: boolean; missing?: unknown[]; invalid?: unknown[] };
  status: string;
  reviewed_by: string | null;
  review_notes: string | null;
}

export interface SafetySignal {
  id: string;
  description: string;
  drug: string | null;
  event: string | null;
  related_case_ids: string[];
  confidence: number | null;
  detected_at: string;
}

export interface CaseDetail {
  case: AeCase;
  codes: MedicalCode[];
  duplicates: DuplicateLink[];
  seriousness: Seriousness | null;
  report: RegulatoryReport | null;
  audit: AuditEntry[];
}
