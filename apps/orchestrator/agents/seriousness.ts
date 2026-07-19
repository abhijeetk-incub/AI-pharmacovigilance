/**
 * Seriousness Assessment Agent (Claude Opus).
 *
 * Safety-critical judgment: classifies the case against the standard seriousness
 * criteria (death, life-threatening, hospitalization, disability, congenital
 * anomaly, other medically important condition) and assigns a priority. The
 * agent must reason against EACH criterion explicitly, not just output a label.
 */
import { AGENT_MODELS, SeriousnessCriteriaSchema } from '@pv/shared';
import { z } from 'zod';
import { completeJson } from '../src/llm.js';
import type { AgentContext, AgentDefinition, AgentOutcome } from '../src/agents/types.js';

const SYSTEM = `You are a senior pharmacovigilance physician performing a seriousness
assessment. Evaluate the case against EACH of the six seriousness criteria and set
a boolean for each:
  - death
  - life_threatening
  - hospitalization (initial or prolonged)
  - disability (persistent/significant)
  - congenital_anomaly
  - other_medically_important
Then set severity: 'fatal' if death; 'serious' if ANY criterion is true; else
'non_serious'. Set priority: 'expedited' for serious/fatal cases, else 'routine'.
Provide a rationale that states your reasoning for EACH criterion explicitly.
This is safety-critical — do not under-call seriousness. Return the structured object.`;

const Assessment = z.object({
  criteria: SeriousnessCriteriaSchema,
  severity: z.enum(['non_serious', 'serious', 'fatal']),
  priority: z.enum(['expedited', 'routine']),
  rationale: z.string().min(1),
});

interface Fields {
  event_description: string | null;
  event_outcome: string | null;
  narrative: string | null;
}

function heuristicAssess(text: string): z.infer<typeof Assessment> {
  const t = text.toLowerCase();
  const has = (...kw: string[]) => kw.some((k) => t.includes(k));
  const death = has('died', 'death', 'fatal', 'deceased');
  const life_threatening = has('life-threatening', 'life threatening', 'icu', 'organ support', 'necrotising', 'necrotizing', 'anaphylax');
  const hospitalization = has(
    'hospitali',
    'admitted',
    'admission',
    ' er ',
    'emergency room',
    'emergency department',
    'inpatient',
    'transfused',
  );
  const disability = has('disabil', 'permanent', 'incapacit');
  const congenital_anomaly = has('congenital', 'birth defect');
  const other_medically_important = false;
  const criteria = {
    death,
    life_threatening,
    hospitalization,
    disability,
    congenital_anomaly,
    other_medically_important,
  };
  const anySerious = Object.values(criteria).some(Boolean);
  const severity = death ? ('fatal' as const) : anySerious ? ('serious' as const) : ('non_serious' as const);
  const lines = Object.entries(criteria)
    .map(([k, v]) => `- ${k}: ${v ? 'YES' : 'no'}`)
    .join('\n');
  return {
    criteria,
    severity,
    priority: severity === 'non_serious' ? 'routine' : 'expedited',
    rationale: `Per-criterion assessment:\n${lines}\nOverall severity: ${severity}.`,
  };
}

export const seriousnessAgent: AgentDefinition = {
  name: 'seriousness',
  model: AGENT_MODELS.seriousness,
  description: 'Classify seriousness against standard criteria with explicit reasoning.',
  systemPrompt: SYSTEM,
  allowedTools: ['get_case', 'save_seriousness_assessment'],
  async run(ctx: AgentContext): Promise<AgentOutcome> {
    const caseRec = await ctx.tool<{ raw_input: string; fields: Fields | null }>('get_case', {
      case_id: ctx.caseId,
    });
    const f = caseRec.fields;
    const text = [f?.event_description, f?.event_outcome, f?.narrative, caseRec.raw_input]
      .filter(Boolean)
      .join('\n');

    const { value, modelUsed } = await completeJson({
      model: AGENT_MODELS.seriousness,
      system: SYSTEM,
      prompt: `Case text:\n"""\n${text}\n"""`,
      schema: Assessment,
      mock: () => heuristicAssess(text),
    });

    await ctx.tool('save_seriousness_assessment', {
      case_id: ctx.caseId,
      severity: value.severity,
      priority: value.priority,
      criteria: value.criteria,
      rationale: value.rationale,
      assessed_by: 'seriousness',
    });

    return {
      ok: true,
      modelUsed,
      output: { severity: value.severity, priority: value.priority, criteria: value.criteria },
      summary: `Seriousness: ${value.severity} (${value.priority}).`,
    };
  },
};
