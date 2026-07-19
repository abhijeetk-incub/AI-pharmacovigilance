/**
 * Signal Detection Agent (Claude Opus, extended thinking).
 *
 * Given a new case plus historically similar cases (same drug and/or event), it
 * reasons across the case cluster to decide whether the case contributes to an
 * emerging safety signal (unexpected frequency/severity/new event type for the
 * drug). Extended thinking is used to reason over the cluster. Surfaces a signal
 * only when the evidence is genuinely notable — it avoids crying wolf.
 */
import { AGENT_MODELS } from '@pv/shared';
import { z } from 'zod';
import { completeJson } from '../src/llm.js';
import type { AgentContext, AgentDefinition, AgentOutcome } from '../src/agents/types.js';

/** Minimum distinct cases (same drug + shared event) to consider a signal. */
const CLUSTER_THRESHOLD = 3;

const STOPWORDS = new Set([
  'with', 'and', 'the', 'severe', 'acute', 'mild', 'chronic', 'patient', 'reaction',
  'symptoms', 'after', 'from', 'that', 'this', 'were', 'have', 'been',
]);

const SYSTEM = `You are a pharmacovigilance safety-signal analyst. You are given a new
case and a cluster of historical cases for the same drug. Reason carefully across
the cluster: is there an emerging safety signal (unexpected frequency, severity,
or a new event type for this drug)? Only conclude 'is_signal: true' when the
evidence is genuinely notable — do NOT flag a signal for every case. Return
is_signal, a concise description, confidence in [0,1], and the related_case_ids.`;

const Signal = z.object({
  is_signal: z.boolean(),
  description: z.string(),
  confidence: z.number().min(0).max(1),
  related_case_ids: z.array(z.string().uuid()),
});

interface Fields {
  suspect_drug: string | null;
  event_description: string | null;
}
interface DrugCase {
  case_id: string;
  event_description: string | null;
}
interface ExistingSignal {
  drug: string | null;
  event: string | null;
}

function eventTokens(event: string): string[] {
  return event
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 5 && !STOPWORDS.has(t));
}

export const signalDetectionAgent: AgentDefinition = {
  name: 'signal-detection',
  model: AGENT_MODELS['signal-detection'],
  description: 'Detect emerging safety signals across a drug/event case cluster.',
  systemPrompt: SYSTEM,
  allowedTools: ['get_case', 'query_cases_by_drug', 'search_similar_cases', 'save_safety_signal', 'list_safety_signals'],
  async run(ctx: AgentContext): Promise<AgentOutcome> {
    const caseRec = await ctx.tool<{ fields: Fields | null }>('get_case', { case_id: ctx.caseId });
    const drug = caseRec.fields?.suspect_drug;
    const event = caseRec.fields?.event_description;
    if (!drug || !event) {
      return { ok: true, output: { is_signal: false, reason: 'insufficient drug/event data' }, summary: 'No signal (missing drug/event).' };
    }

    const cohort = await ctx.tool<DrugCase[]>('query_cases_by_drug', { drug, limit: 200 });
    const tokens = eventTokens(event);
    const cluster = cohort.filter(
      (c) => c.event_description && tokens.some((t) => c.event_description!.toLowerCase().includes(t)),
    );
    const clusterIds = Array.from(new Set([ctx.caseId, ...cluster.map((c) => c.case_id)]));

    if (clusterIds.length < CLUSTER_THRESHOLD) {
      return {
        ok: true,
        output: { is_signal: false, cluster_size: clusterIds.length },
        summary: `No signal: cluster of ${clusterIds.length} < threshold ${CLUSTER_THRESHOLD} for ${drug}.`,
      };
    }

    // Dedupe: don't re-record a signal already flagged for this drug+event.
    const existing = await ctx.tool<ExistingSignal[]>('list_safety_signals', { limit: 200 });
    const alreadyFlagged = existing.some(
      (s) =>
        s.drug?.toLowerCase() === drug.toLowerCase() &&
        !!s.event &&
        tokens.some((t) => s.event!.toLowerCase().includes(t)),
    );

    const { value: signal, modelUsed } = await completeJson({
      model: AGENT_MODELS['signal-detection'],
      system: SYSTEM,
      thinking: true, // extended thinking to reason over the cluster
      prompt: `New case ${ctx.caseId}: drug=${drug}, event=${event}\nCluster (${clusterIds.length} cases for ${drug}):\n${cluster
        .map((c) => `  - ${c.case_id}: ${c.event_description}`)
        .join('\n')}`,
      schema: Signal,
      mock: () => ({
        is_signal: true,
        description: `Emerging signal: ${clusterIds.length} reports of "${event}" for ${drug} — unexpected frequency for this reaction.`,
        confidence: Math.min(0.6 + 0.1 * clusterIds.length, 0.95),
        related_case_ids: clusterIds,
      }),
    });

    if (signal.is_signal && !alreadyFlagged) {
      await ctx.tool('save_safety_signal', {
        description: signal.description,
        drug,
        event,
        related_case_ids: signal.related_case_ids.length ? signal.related_case_ids : clusterIds,
        confidence: signal.confidence,
        detected_by: 'signal-detection',
      });
    }

    return {
      ok: true,
      modelUsed,
      output: {
        is_signal: signal.is_signal,
        cluster_size: clusterIds.length,
        recorded: signal.is_signal && !alreadyFlagged,
        already_flagged: alreadyFlagged,
      },
      summary: signal.is_signal
        ? `Signal ${alreadyFlagged ? '(already flagged)' : 'recorded'}: ${drug} / ${event} across ${clusterIds.length} cases.`
        : `No signal for ${drug} / ${event}.`,
    };
  },
};
