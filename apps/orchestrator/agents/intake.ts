/**
 * Intake Agent (Claude Sonnet).
 *
 * Extracts structured ICSR case data from raw email text, portal-form JSON, or
 * voice/pdf transcript text. Handles messy/incomplete input gracefully — returns
 * null for fields it cannot find rather than guessing. Writes the result back
 * via the pv-database save_case_fields tool.
 */
import { AGENT_MODELS } from '@pv/shared';
import { z } from 'zod';
import { completeJson } from '../src/llm.js';
import type { AgentContext, AgentDefinition, AgentOutcome } from '../src/agents/types.js';

const IntakeFields = z.object({
  patient_initials: z.string().nullable(),
  patient_age: z.number().int().nullable(),
  patient_age_unit: z.string().nullable(),
  patient_sex: z.string().nullable(),
  patient_weight_kg: z.number().nullable(),
  reporter_name: z.string().nullable(),
  reporter_type: z.string().nullable(),
  reporter_email: z.string().nullable(),
  reporter_phone: z.string().nullable(),
  suspect_drug: z.string().nullable(),
  drug_indication: z.string().nullable(),
  drug_dose: z.string().nullable(),
  drug_route: z.string().nullable(),
  event_description: z.string().nullable(),
  event_onset_date: z.string().nullable(),
  event_outcome: z.string().nullable(),
  narrative: z.string().nullable(),
});
type IntakeFields = z.infer<typeof IntakeFields>;

const SYSTEM = `You are a pharmacovigilance intake specialist. Extract structured
adverse-event case data from the raw report. The source may be an email, a portal
form (JSON), or a voice/pdf transcript.

Extract: patient demographics (initials, age, age unit, sex, weight), suspect drug
(+ indication, dose, route), adverse event description, event onset date (ISO
YYYY-MM-DD), event outcome, and reporter contact info (name, type, email, phone).

Rules:
- Return null for any field you cannot find in the text. NEVER guess or fabricate.
- Normalize dates to ISO YYYY-MM-DD.
- Write a concise clinical narrative in the 'narrative' field.
Return only the structured object.`;

function nullableRecord(existing: Record<string, unknown> | null): IntakeFields {
  const e = existing ?? {};
  const s = (k: string): string | null => (e[k] == null ? null : String(e[k]));
  const n = (k: string): number | null => (e[k] == null ? null : Number(e[k]));
  return {
    patient_initials: s('patient_initials'),
    patient_age: n('patient_age'),
    patient_age_unit: s('patient_age_unit'),
    patient_sex: s('patient_sex'),
    patient_weight_kg: n('patient_weight_kg'),
    reporter_name: s('reporter_name'),
    reporter_type: s('reporter_type'),
    reporter_email: s('reporter_email'),
    reporter_phone: s('reporter_phone'),
    suspect_drug: s('suspect_drug'),
    drug_indication: s('drug_indication'),
    drug_dose: s('drug_dose'),
    drug_route: s('drug_route'),
    event_description: s('event_description'),
    event_onset_date: s('event_onset_date'),
    event_outcome: s('event_outcome'),
    narrative: s('narrative'),
  };
}

/** Deterministic heuristic extraction for mock mode / offline runs. */
function heuristicExtract(raw: string): IntakeFields {
  const base = nullableRecord(null);
  const drugMatch = raw.match(/\b(diltiazem|cardizem|metformin|atorvastatin|warfarin|coumadin|lisinopril|semaglutide|ozempic|wegovy|ibuprofen|amoxicillin|simvastatin|omeprazole)\b/i);
  if (drugMatch) base.suspect_drug = drugMatch[1]!.replace(/^./, (c) => c.toUpperCase());
  const age = raw.match(/(\d{1,3})\s*(?:year|yr|yo|y\/o|years old)/i);
  if (age) {
    base.patient_age = Number(age[1]);
    base.patient_age_unit = 'years';
  }
  if (/\bfemale\b|\bwoman\b|\bshe\b|\bher\b/i.test(raw)) base.patient_sex = 'female';
  else if (/\bmale\b|\bman\b|\bhe\b|\bhis\b/i.test(raw)) base.patient_sex = 'male';
  const initials = raw.match(/initials?\s+([A-Z]\.?[A-Z]\.?)/i);
  if (initials) base.patient_initials = initials[1]!.toUpperCase();
  const iso = raw.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) base.event_onset_date = iso[1]!;
  const email = raw.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  if (email) base.reporter_email = email[0]!;
  base.narrative = raw.slice(0, 400);
  return base;
}

export const intakeAgent: AgentDefinition = {
  name: 'intake',
  model: AGENT_MODELS.intake,
  description: 'Extract structured ICSR fields from a raw AE report.',
  systemPrompt: SYSTEM,
  allowedTools: ['get_case', 'save_case_fields', 'get_document', 'list_case_documents'],
  async run(ctx: AgentContext): Promise<AgentOutcome> {
    const caseRec = await ctx.tool<{
      raw_input: string;
      source_channel: string;
      fields: Record<string, unknown> | null;
    }>('get_case', { case_id: ctx.caseId });

    const { value: fields, modelUsed } = await completeJson({
      model: AGENT_MODELS.intake,
      system: SYSTEM,
      prompt: `Source channel: ${caseRec.source_channel}\n\nRaw report:\n"""\n${caseRec.raw_input}\n"""`,
      schema: IntakeFields,
      // Mock: prefer pre-extracted seed fields; otherwise heuristic parse.
      mock: () =>
        caseRec.fields && caseRec.fields.suspect_drug
          ? nullableRecord(caseRec.fields)
          : heuristicExtract(caseRec.raw_input),
    });

    await ctx.tool('save_case_fields', { case_id: ctx.caseId, fields });

    const found = Object.entries(fields).filter(([, v]) => v != null).length;
    return {
      ok: true,
      modelUsed,
      output: { fields, fields_found: found },
      summary: `Intake extracted ${found} fields; drug=${fields.suspect_drug ?? 'unknown'}, event=${fields.event_description ?? 'unknown'}`,
    };
  },
};
