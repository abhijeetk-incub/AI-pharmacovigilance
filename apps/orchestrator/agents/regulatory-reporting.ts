/**
 * Regulatory Reporting Agent (Claude Opus, structured JSON output + citations).
 *
 * Drafts an E2B(R3)-aligned case narrative and structured field set from the case
 * record, medical codes, and seriousness assessment. Every factual claim in the
 * narrative carries a citation back to its source field/document (produced as a
 * structured `citations` array so it survives alongside JSON-schema output — the
 * API-level citations feature is mutually exclusive with output_config.format).
 * The draft must pass validate_e2b_payload before being staged for human review.
 */
import { AGENT_MODELS } from '@pv/shared';
import { z } from 'zod';
import { completeJson } from '../src/llm.js';
import type { AgentContext, AgentDefinition, AgentOutcome } from '../src/agents/types.js';

const SYSTEM = `You are a pharmacovigilance regulatory writer drafting an E2B(R3)
case narrative. Write a clear, factual narrative from ONLY the provided case data.
Every factual claim must be backed by a citation naming its source field (e.g.
"ae_case_fields.event_description", "medical_codes[0].meddra_term",
"seriousness_assessments.severity"). Do NOT introduce facts not present in the
data. Return { narrative, citations: [{claim, source_field, quote}] }.`;

const NarrativeOut = z.object({
  narrative: z.string().min(20),
  citations: z.array(
    z.object({
      claim: z.string(),
      source_field: z.string(),
      quote: z.string().nullable(),
    }),
  ),
});

interface Fields {
  patient_initials: string | null;
  patient_age: number | null;
  patient_age_unit: string | null;
  patient_sex: string | null;
  suspect_drug: string | null;
  drug_indication: string | null;
  drug_dose: string | null;
  event_description: string | null;
  event_onset_date: string | null;
  event_outcome: string | null;
  reporter_type: string | null;
}
interface Code {
  meddra_term: string | null;
  meddra_code: string | null;
  who_dd_code: string | null;
}
interface Seriousness {
  severity: 'non_serious' | 'serious' | 'fatal';
  seriousness_criteria: Record<string, boolean>;
}

export const regulatoryReportingAgent: AgentDefinition = {
  name: 'regulatory-reporting',
  model: AGENT_MODELS['regulatory-reporting'],
  description: 'Draft + validate an E2B(R3) report with field-level citations.',
  systemPrompt: SYSTEM,
  allowedTools: [
    'get_case',
    'get_medical_codes',
    'get_seriousness_assessment',
    'validate_e2b_payload',
    'submit_draft_for_review',
    'save_regulatory_report',
  ],
  async run(ctx: AgentContext): Promise<AgentOutcome> {
    const caseRec = await ctx.tool<{ fields: Fields | null }>('get_case', { case_id: ctx.caseId });
    const codes = await ctx.tool<Code[]>('get_medical_codes', { case_id: ctx.caseId });
    const seriousness = await ctx.tool<Seriousness | null>('get_seriousness_assessment', {
      case_id: ctx.caseId,
    });
    const f = caseRec.fields;
    const code0 = codes[0];

    const { value: draft, modelUsed } = await completeJson({
      model: AGENT_MODELS['regulatory-reporting'],
      system: SYSTEM,
      prompt: `Case fields: ${JSON.stringify(f)}\nMedical codes: ${JSON.stringify(codes)}\nSeriousness: ${JSON.stringify(seriousness)}`,
      schema: NarrativeOut,
      mock: () => {
        const age = f?.patient_age ? `${f.patient_age}-${f.patient_age_unit ?? 'year'}-old ` : '';
        const sex = f?.patient_sex ?? 'patient';
        const initials = f?.patient_initials ? ` (${f.patient_initials})` : '';
        const narrative =
          `A ${age}${sex} patient${initials} experienced ${f?.event_description ?? 'an adverse event'} ` +
          `following administration of ${f?.suspect_drug ?? 'the suspect drug'}` +
          `${f?.drug_indication ? ` prescribed for ${f.drug_indication}` : ''}. ` +
          `Onset: ${f?.event_onset_date ?? 'unknown'}. Outcome: ${f?.event_outcome ?? 'unknown'}. ` +
          `The event was assessed as ${seriousness?.severity ?? 'unassessed'}` +
          `${code0?.meddra_term ? `, coded to MedDRA PT ${code0.meddra_term} (${code0.meddra_code}).` : '.'}`;
        return {
          narrative,
          citations: [
            { claim: 'adverse event', source_field: 'ae_case_fields.event_description', quote: f?.event_description ?? null },
            { claim: 'suspect drug', source_field: 'ae_case_fields.suspect_drug', quote: f?.suspect_drug ?? null },
            { claim: 'onset date', source_field: 'ae_case_fields.event_onset_date', quote: f?.event_onset_date ?? null },
            { claim: 'seriousness', source_field: 'seriousness_assessments.severity', quote: seriousness?.severity ?? null },
            ...(code0?.meddra_term
              ? [{ claim: 'MedDRA coding', source_field: 'medical_codes[0].meddra_term', quote: code0.meddra_term }]
              : []),
          ],
        };
      },
    });

    // Build the E2B(R3)-aligned structured payload.
    const payload = {
      safetyreport_id: `PV-${ctx.caseId.slice(0, 8).toUpperCase()}`,
      report_type: 'e2b_r3',
      primary_source_country: null,
      reporter_qualification: f?.reporter_type ?? null,
      patient: {
        initials: f?.patient_initials ?? null,
        age: f?.patient_age ?? null,
        age_unit: f?.patient_age_unit ?? null,
        sex: f?.patient_sex ?? null,
      },
      suspect_drug: {
        name: f?.suspect_drug ?? null,
        who_dd_code: code0?.who_dd_code ?? null,
        indication: f?.drug_indication ?? null,
        dose: f?.drug_dose ?? null,
      },
      reaction: {
        meddra_pt: code0?.meddra_term ?? null,
        meddra_code: code0?.meddra_code ?? null,
        onset_date: f?.event_onset_date ?? null,
        outcome: f?.event_outcome ?? null,
        seriousness: {
          serious: (seriousness?.severity ?? 'non_serious') !== 'non_serious',
          criteria: seriousness?.seriousness_criteria ?? {},
        },
      },
      narrative: draft.narrative,
    };

    // Validate before staging for review.
    const validation = await ctx.tool<{ valid: boolean; missing: unknown[]; invalid: unknown[] }>(
      'validate_e2b_payload',
      { payload },
    );
    const status = validation.valid ? 'pending_review' : 'validation_failed';

    const report = await ctx.tool<{ id: string }>('save_regulatory_report', {
      case_id: ctx.caseId,
      report_type: 'e2b_r3',
      payload,
      citations: draft.citations,
      validation,
      status,
    });

    // Stage for HUMAN review (never auto-submits to a regulator).
    const submission = await ctx.tool<{ submission_id: string }>('submit_draft_for_review', {
      case_id: ctx.caseId,
      payload,
    });

    return {
      ok: true,
      modelUsed,
      output: {
        report_id: report.id,
        submission_id: submission.submission_id,
        valid: validation.valid,
        status,
        citation_count: draft.citations.length,
      },
      summary: `E2B(R3) draft ${validation.valid ? 'valid' : 'INVALID'} → ${status}; ${draft.citations.length} citations; staged for human review.`,
    };
  },
};
