/**
 * Medical Coding Agent (Claude Sonnet, tool use).
 *
 * Converts patient-reported symptom text + drug name into standardized MedDRA
 * preferred terms and WHO-DD codes. ALWAYS calls the terminology list_candidates
 * tool (never recalls codes from memory) and reasons over the candidates to pick
 * the best match with a stated rationale. Low-confidence picks are flagged for
 * human review instead of guessed.
 */
import { AGENT_MODELS } from '@pv/shared';
import { z } from 'zod';
import { completeJson } from '../src/llm.js';
import type { AgentContext, AgentDefinition, AgentOutcome } from '../src/agents/types.js';

const REVIEW_THRESHOLD = 0.5;

const SYSTEM = `You are a MedDRA coding specialist. You are given a patient-reported
symptom and a list of candidate MedDRA preferred terms (with similarity scores).
Choose the single best-matching candidate and explain why. Do NOT invent codes or
choose a term not in the candidate list. If no candidate is a good clinical match,
set needs_review=true and give low confidence. Return the chosen candidate index,
a confidence in [0,1], a short rationale, and needs_review.`;

const Pick = z.object({
  chosen_index: z.number().int().min(-1),
  confidence: z.number().min(0).max(1),
  rationale: z.string(),
  needs_review: z.boolean(),
});

interface Candidate {
  preferred_term: string;
  meddra_code: string;
  confidence: number;
}

export const medicalCodingAgent: AgentDefinition = {
  name: 'medical-coding',
  model: AGENT_MODELS['medical-coding'],
  description: 'Assign MedDRA + WHO-DD codes to a case, reasoning over candidates.',
  systemPrompt: SYSTEM,
  allowedTools: ['get_case', 'list_candidates', 'lookup_who_dd', 'save_medical_codes'],
  async run(ctx: AgentContext): Promise<AgentOutcome> {
    const caseRec = await ctx.tool<{
      fields: {
        event_description: string | null;
        suspect_drug: string | null;
        additional_events: string[] | null;
      } | null;
    }>('get_case', { case_id: ctx.caseId });
    const fields = caseRec.fields;
    const events = [
      fields?.event_description,
      ...(Array.isArray(fields?.additional_events) ? fields!.additional_events : []),
    ].filter((e): e is string => !!e);

    // WHO-DD for the suspect drug.
    let whoDdCode: string | null = null;
    if (fields?.suspect_drug) {
      const dd = await ctx.tool<{ match: { who_dd_code: string } | null }>('lookup_who_dd', {
        drug_name: fields.suspect_drug,
      });
      whoDdCode = dd.match?.who_dd_code ?? null;
    }

    const codes: Array<Record<string, unknown>> = [];
    let anyReview = false;
    let modelUsed: string | null = null;

    for (const event of events) {
      const { candidates } = await ctx.tool<{ candidates: Candidate[] }>('list_candidates', {
        free_text_symptom: event,
        top_n: 5,
      });

      if (candidates.length === 0) {
        codes.push({
          source_text: event,
          meddra_term: null,
          meddra_code: null,
          who_dd_code: whoDdCode,
          confidence: 0,
          needs_review: true,
          rationale: 'No candidate MedDRA terms found; requires manual coding.',
        });
        anyReview = true;
        continue;
      }

      const { value: pick, modelUsed: mu } = await completeJson({
        model: AGENT_MODELS['medical-coding'],
        system: SYSTEM,
        prompt: `Symptom: "${event}"\nCandidates:\n${candidates
          .map((c, i) => `  [${i}] ${c.preferred_term} (${c.meddra_code}) score=${c.confidence}`)
          .join('\n')}`,
        schema: Pick,
        mock: () => {
          const best = candidates[0]!;
          const needsReview = best.confidence < REVIEW_THRESHOLD;
          return {
            chosen_index: 0,
            confidence: best.confidence,
            rationale: `Best lexical/clinical match among ${candidates.length} candidates: ${best.preferred_term}.`,
            needs_review: needsReview,
          };
        },
      });
      modelUsed = mu;
      const chosen = pick.chosen_index >= 0 ? candidates[pick.chosen_index] : undefined;
      const needsReview = pick.needs_review || pick.confidence < REVIEW_THRESHOLD || !chosen;
      if (needsReview) anyReview = true;
      codes.push({
        source_text: event,
        meddra_term: chosen?.preferred_term ?? null,
        meddra_code: chosen?.meddra_code ?? null,
        who_dd_code: whoDdCode,
        confidence: pick.confidence,
        needs_review: needsReview,
        rationale: pick.rationale,
      });
    }

    if (codes.length > 0) {
      await ctx.tool('save_medical_codes', {
        case_id: ctx.caseId,
        coded_by_agent: 'medical-coding',
        codes,
      });
    }

    return {
      ok: true,
      modelUsed,
      output: { codes, who_dd_code: whoDdCode, needs_review: anyReview },
      summary: `Coded ${codes.length} event(s); WHO-DD=${whoDdCode ?? 'n/a'}${anyReview ? '; some flagged for review' : ''}.`,
    };
  },
};
