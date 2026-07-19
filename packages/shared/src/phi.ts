/**
 * PHI/PII redaction. Applied before ANY case data is:
 *   - written to a log or the agent_task_log audit trail, or
 *   - sent to a non-Claude third party (e.g. the Voyage embeddings API).
 *
 * This is defense-in-depth, not a substitute for a BAA / provider-side
 * controls (see SECURITY.md). It is deliberately conservative: it strips
 * common direct identifiers. Free text may still contain quasi-identifiers,
 * so keep the volume of text sent externally minimal.
 */

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g;
// ISO or US dates — dates of birth / event dates are quasi-identifiers.
const DATE_RE = /\b(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/g;
// "initials J.D." or standalone "M.K."
const INITIALS_RE = /\b([A-Z]\.){1,3}\b/g;
const URL_RE = /\bhttps?:\/\/\S+/g;

export interface RedactOptions {
  /** Also redact dates (default true — dates are quasi-identifiers for ICSRs). */
  redactDates?: boolean;
  /** Also redact 2-3 letter initials patterns (default true). */
  redactInitials?: boolean;
}

/** Redact direct identifiers from free text. */
export function redactPhi(input: string, opts: RedactOptions = {}): string {
  const { redactDates = true, redactInitials = true } = opts;
  let out = input
    .replace(URL_RE, '[URL]')
    .replace(EMAIL_RE, '[EMAIL]')
    .replace(SSN_RE, '[SSN]')
    .replace(PHONE_RE, (m) => (m.replace(/\D/g, '').length >= 9 ? '[PHONE]' : m));
  if (redactInitials) out = out.replace(INITIALS_RE, '[INITIALS]');
  if (redactDates) out = out.replace(DATE_RE, '[DATE]');
  return out;
}

/**
 * Redact a structured object's known-identifier fields (patient/reporter
 * identifiers), returning a shallow copy safe to embed or log. Unknown fields
 * are passed through so downstream code still works.
 */
const IDENTIFIER_KEYS = new Set([
  'patient_initials',
  'patientInitials',
  'reporter_name',
  'reporterName',
  'reporter_email',
  'reporterEmail',
  'reporter_phone',
  'reporterPhone',
  'patient_age',
  'patientAge',
  'patient_weight_kg',
  'patientWeightKg',
  'event_onset_date',
  'eventOnsetDate',
]);

export function redactRecord<T extends Record<string, unknown>>(record: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (IDENTIFIER_KEYS.has(k)) {
      out[k] = v == null ? v : '[REDACTED]';
    } else if (typeof v === 'string') {
      out[k] = redactPhi(v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

/** Short, redacted one-line summary for the audit log. */
export function auditSummary(input: unknown, maxLen = 500): string {
  const text = typeof input === 'string' ? input : JSON.stringify(input);
  const redacted = redactPhi(text);
  return redacted.length > maxLen ? `${redacted.slice(0, maxLen)}…` : redacted;
}

/**
 * Build a de-identified summary suitable for embedding (duplicate detection).
 * Keeps clinically meaningful tokens (drug, event, age band, sex) but drops
 * direct identifiers. Age is coarsened into a decade band.
 */
export function deidentifiedSummary(fields: {
  suspect_drug?: string | null;
  event_description?: string | null;
  patient_sex?: string | null;
  patient_age?: number | null;
  drug_indication?: string | null;
  event_outcome?: string | null;
}): string {
  const ageBand =
    fields.patient_age != null ? `${Math.floor(fields.patient_age / 10) * 10}s` : 'unknown-age';
  const parts = [
    `drug: ${fields.suspect_drug ?? 'unknown'}`,
    `event: ${fields.event_description ?? 'unknown'}`,
    `sex: ${fields.patient_sex ?? 'unknown'}`,
    `age band: ${ageBand}`,
    fields.drug_indication ? `indication: ${fields.drug_indication}` : '',
    fields.event_outcome ? `outcome: ${fields.event_outcome}` : '',
  ].filter(Boolean);
  return redactPhi(parts.join('; '), { redactInitials: true, redactDates: true });
}
