/**
 * Duplicate Detection Agent (Claude Haiku + Voyage AI embeddings).
 *
 * Pipeline: build a DE-IDENTIFIED summary of the case → embed via Voyage →
 * store the embedding (pv-database) → pgvector search for the top-5 nearest
 * cases → Claude Haiku reasons over each candidate pair and decides
 * confirmed / likely / not-duplicate with a short rationale → write duplicate_links.
 *
 * Only de-identified text is embedded (Voyage never receives raw PHI).
 */
import { AGENT_MODELS, deidentifiedSummary } from '@pv/shared';
import { z } from 'zod';
import { completeJson } from '../src/llm.js';
import { embed } from '../src/embeddings.js';
import type { AgentContext, AgentDefinition, AgentOutcome } from '../src/agents/types.js';

const CONSIDER_THRESHOLD = 0.5;
const LIKELY_THRESHOLD = 0.72;
const CONFIRM_THRESHOLD = 0.9;

const SYSTEM = `You are a pharmacovigilance duplicate-detection analyst. Given a new
case summary and a candidate case summary with a vector similarity score, decide
whether they describe the SAME adverse event report: 'confirmed' (clearly the same
case), 'likely' (probably the same), or 'not_duplicate'. Same drug + same event +
compatible patient demographics/dates suggests a duplicate. Return the decision, a
confidence in [0,1], and a one-line rationale.`;

const Decision = z.object({
  decision: z.enum(['confirmed', 'likely', 'not_duplicate']),
  confidence: z.number().min(0).max(1),
  rationale: z.string(),
});

interface Fields {
  suspect_drug: string | null;
  event_description: string | null;
  patient_sex: string | null;
  patient_age: number | null;
  drug_indication: string | null;
  event_outcome: string | null;
}
interface Candidate {
  case_id: string;
  similarity: number;
  suspect_drug: string | null;
  event_description: string | null;
}

export const duplicateDetectionAgent: AgentDefinition = {
  name: 'duplicate-detection',
  model: AGENT_MODELS['duplicate-detection'],
  description: 'Embed the case and detect duplicate reports via pgvector + reasoning.',
  systemPrompt: SYSTEM,
  allowedTools: ['get_case', 'save_case_embedding', 'search_similar_cases', 'save_duplicate_link'],
  async run(ctx: AgentContext): Promise<AgentOutcome> {
    const caseRec = await ctx.tool<{ fields: Fields | null }>('get_case', { case_id: ctx.caseId });
    const summary = deidentifiedSummary(caseRec.fields ?? {});

    // Embed (de-identified) + store.
    const { vector, model } = await embed(summary);
    await ctx.tool('save_case_embedding', {
      case_id: ctx.caseId,
      embedding: vector,
      model_name: model,
    });

    // Nearest neighbours (excluding self).
    const candidates = await ctx.tool<Candidate[]>('search_similar_cases', {
      embedding: vector,
      top_k: 5,
      exclude_case_id: ctx.caseId,
    });

    const links: Array<Record<string, unknown>> = [];
    let modelUsed: string | null = null;

    for (const cand of candidates.filter((c) => c.similarity >= CONSIDER_THRESHOLD)) {
      const { value: decision, modelUsed: mu } = await completeJson({
        model: AGENT_MODELS['duplicate-detection'],
        system: SYSTEM,
        prompt: `New case: ${summary}\nCandidate (${cand.case_id}): drug=${cand.suspect_drug}, event=${cand.event_description}\nVector similarity: ${cand.similarity.toFixed(3)}`,
        schema: Decision,
        mock: () => {
          const decision =
            cand.similarity >= CONFIRM_THRESHOLD
              ? ('confirmed' as const)
              : cand.similarity >= LIKELY_THRESHOLD
                ? ('likely' as const)
                : ('not_duplicate' as const);
          return {
            decision,
            confidence: cand.similarity,
            rationale: `Vector similarity ${cand.similarity.toFixed(2)} between drug/event summaries.`,
          };
        },
      });
      modelUsed = mu;
      if (decision.decision !== 'not_duplicate') {
        await ctx.tool('save_duplicate_link', {
          case_id_a: ctx.caseId,
          case_id_b: cand.case_id,
          similarity_score: Number(cand.similarity.toFixed(4)),
          status: decision.decision, // 'confirmed' | 'likely'
          rationale: decision.rationale,
          detected_by: 'duplicate-detection',
        });
        links.push({ case_id: cand.case_id, status: decision.decision, similarity: cand.similarity });
      }
    }

    return {
      ok: true,
      modelUsed,
      output: { candidates_considered: candidates.length, duplicate_links: links },
      summary: `Checked ${candidates.length} candidates; recorded ${links.length} duplicate link(s).`,
    };
  },
};
