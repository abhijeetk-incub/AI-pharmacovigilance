/**
 * E2B(R3) draft validation. This is a pragmatic subset of the required E2B(R3)
 * field rules — enough to gate an incomplete draft, not a full ICH conformance
 * validator. Each rule reports a machine-readable field path + message.
 */
export interface FieldIssue {
  field: string;
  message: string;
}
export interface ValidationResult {
  valid: boolean;
  missing: FieldIssue[];
  invalid: FieldIssue[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function get(obj: any, path: string): unknown {
  return path.split('.').reduce((acc, k) => (acc == null ? acc : acc[k]), obj);
}

function isNonEmpty(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  return true;
}

/** Required (must be present + non-empty). */
const REQUIRED: FieldIssue[] = [
  { field: 'safetyreport_id', message: 'C.1.1 Safety report unique identifier is required' },
  { field: 'report_type', message: 'report type is required' },
  { field: 'patient', message: 'patient block is required' },
  { field: 'suspect_drug.name', message: 'G.k suspect drug name is required' },
  { field: 'reaction.meddra_pt', message: 'E.i.2.1b reaction MedDRA PT is required' },
  { field: 'reaction.onset_date', message: 'E.i reaction onset date is recommended', },
  { field: 'narrative', message: 'H.1 case narrative is required' },
  {
    field: 'reaction.seriousness.serious',
    message: 'E.i.3.1 seriousness flag is required',
  },
];

/** At least ONE of these patient identifiers must be present (identifiable patient). */
const PATIENT_IDENTIFIERS = ['patient.initials', 'patient.age', 'patient.sex'];

export function validateE2b(payload: unknown): ValidationResult {
  const missing: FieldIssue[] = [];
  const invalid: FieldIssue[] = [];

  for (const rule of REQUIRED) {
    if (!isNonEmpty(get(payload, rule.field))) missing.push(rule);
  }

  // Identifiable patient: need at least one identifier.
  const hasPatientId = PATIENT_IDENTIFIERS.some((p) => isNonEmpty(get(payload, p)));
  if (!hasPatientId) {
    missing.push({
      field: 'patient',
      message: 'identifiable patient: at least one of initials/age/sex is required',
    });
  }

  // Type / format checks.
  const serious = get(payload, 'reaction.seriousness.serious');
  if (serious !== undefined && typeof serious !== 'boolean') {
    invalid.push({
      field: 'reaction.seriousness.serious',
      message: 'must be a boolean',
    });
  }
  const onset = get(payload, 'reaction.onset_date');
  if (isNonEmpty(onset) && typeof onset === 'string' && !/^\d{4}-\d{2}-\d{2}$/.test(onset)) {
    invalid.push({ field: 'reaction.onset_date', message: 'must be an ISO date (YYYY-MM-DD)' });
  }
  const narrative = get(payload, 'narrative');
  if (isNonEmpty(narrative) && typeof narrative === 'string' && narrative.trim().length < 20) {
    invalid.push({ field: 'narrative', message: 'narrative is too short to be meaningful' });
  }

  return { valid: missing.length === 0 && invalid.length === 0, missing, invalid };
}
