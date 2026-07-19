/**
 * Validation Agent (Claude Haiku).
 *
 * Checks a case against the four mandatory ICSR elements (identifiable patient,
 * identifiable reporter, suspect drug, adverse event). If fields are missing it
 * generates specific, non-generic follow-up questions and (if reporter contact
 * exists) sends a follow-up email, then marks the case input_required and stops.
 * If all mandatory fields are present, the case is validated and continues.
 */
import { AGENT_MODELS } from '@pv/shared';
import { z } from 'zod';
import { completeJson } from '../src/llm.js';
import type { AgentContext, AgentDefinition, AgentOutcome } from '../src/agents/types.js';

const SYSTEM = `You are a pharmacovigilance case validator. Given a structured case
record and a list of MISSING mandatory ICSR elements, write specific, non-generic
follow-up questions that would elicit exactly the missing information. Ask only
about what is missing. Be concise and professional. Return { questions: string[] }.`;

const Questions = z.object({ questions: z.array(z.string()).min(1) });

interface CaseFields {
  patient_initials: string | null;
  patient_age: number | null;
  patient_sex: string | null;
  reporter_name: string | null;
  reporter_email: string | null;
  reporter_phone: string | null;
  suspect_drug: string | null;
  event_description: string | null;
}

const QUESTION_TEMPLATES: Record<string, string> = {
  identifiable_patient:
    'Could you provide any patient identifier (initials, age, or sex) for this report?',
  identifiable_reporter:
    'Could you share your name and preferred contact details as the reporter?',
  suspect_drug: 'Which medicine (suspect drug) is this report about, including strength if known?',
  adverse_event: 'Please describe the adverse event/reaction the patient experienced.',
};

export const validationAgent: AgentDefinition = {
  name: 'validation',
  model: AGENT_MODELS.validation,
  description: 'Validate mandatory ICSR fields; request missing info if needed.',
  systemPrompt: SYSTEM,
  allowedTools: ['get_case', 'send_followup_email'],
  async run(ctx: AgentContext): Promise<AgentOutcome> {
    const caseRec = await ctx.tool<{ fields: CaseFields | null }>('get_case', {
      case_id: ctx.caseId,
    });
    const f = caseRec.fields;
    const missing: string[] = [];
    if (!f || (f.patient_initials == null && f.patient_age == null && f.patient_sex == null)) {
      missing.push('identifiable_patient');
    }
    if (!f || (f.reporter_name == null && f.reporter_email == null && f.reporter_phone == null)) {
      missing.push('identifiable_reporter');
    }
    if (!f || f.suspect_drug == null) missing.push('suspect_drug');
    if (!f || f.event_description == null) missing.push('adverse_event');

    if (missing.length === 0) {
      return {
        ok: true,
        output: { validated: true, missing: [] },
        summary: 'All four mandatory ICSR elements present; case validated.',
      };
    }

    // Generate targeted follow-up questions.
    const { value, modelUsed } = await completeJson({
      model: AGENT_MODELS.validation,
      system: SYSTEM,
      prompt: `Case fields: ${JSON.stringify(f)}\nMissing mandatory elements: ${missing.join(', ')}`,
      schema: Questions,
      mock: () => ({ questions: missing.map((m) => QUESTION_TEMPLATES[m] ?? `Please provide: ${m}`) }),
    });

    let emailed = false;
    if (f?.reporter_email) {
      await ctx.tool('send_followup_email', {
        to: f.reporter_email,
        case_id: ctx.caseId,
        questions: value.questions,
      });
      emailed = true;
    }

    return {
      ok: true,
      modelUsed,
      output: { validated: false, missing, questions: value.questions, followup_emailed: emailed },
      summary: `Missing ${missing.join(', ')}; ${emailed ? 'follow-up emailed' : 'no reporter contact'}. Case set to input_required.`,
      nextStatus: 'input_required',
      stop: true,
    };
  },
};
