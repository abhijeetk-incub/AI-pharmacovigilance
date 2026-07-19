/**
 * AE-report detection heuristic, shared by every provider (mock + real). Keeps
 * the "does this email look like an adverse-event report" logic in one place
 * instead of duplicated per provider.
 */
export const AE_KEYWORDS = [
  'adverse',
  'reaction',
  'side effect',
  'adr',
  'suspected',
  'ae report',
  'safety',
];

export const SENDER_ALLOWLIST_SUFFIXES = [
  '.org',
  '.health',
  'clinic',
  'hospital',
  'pharmacy',
  'example.com',
  'gmail.com',
  'incubxperts.com'
];

/** Subject/body keyword match + sender allowlist match. */
export function looksLikeAeReport(from: string, subject: string, body: string): boolean {
  const text = `${subject} ${body}`.toLowerCase();
  const keywordHit = AE_KEYWORDS.some((k) => text.includes(k));
  const senderOk = SENDER_ALLOWLIST_SUFFIXES.some((s) => from.toLowerCase().includes(s));
  return keywordHit && senderOk;
}
