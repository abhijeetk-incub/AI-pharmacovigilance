/**
 * Notification templates. Agents pass a template name + structured `data` rather
 * than hand-written prose, so notifications are consistent and PHI-aware.
 */
import { z } from 'zod';

export const TEMPLATE_NAMES = ['case_escalated', 'report_drafted', 'followup_needed'] as const;
export type TemplateName = (typeof TEMPLATE_NAMES)[number];

export interface RenderedMessage {
  subject: string;
  message: string;
}

const schemas = {
  case_escalated: z.object({
    case_id: z.string(),
    severity: z.string(),
    drug: z.string().optional(),
    event: z.string().optional(),
    reason: z.string().optional(),
  }),
  report_drafted: z.object({
    case_id: z.string(),
    report_id: z.string().optional(),
    report_type: z.string().default('E2B(R3)'),
    valid: z.boolean().optional(),
  }),
  followup_needed: z.object({
    case_id: z.string(),
    missing: z.array(z.string()).default([]),
    reporter: z.string().optional(),
  }),
} as const;

export function render(template: TemplateName, data: unknown): RenderedMessage {
  switch (template) {
    case 'case_escalated': {
      const d = schemas.case_escalated.parse(data);
      return {
        subject: `⚠️ Case escalated: ${d.severity.toUpperCase()} (${d.case_id})`,
        message: [
          `A case has been escalated as *${d.severity}*.`,
          d.drug ? `Drug: ${d.drug}` : '',
          d.event ? `Event: ${d.event}` : '',
          d.reason ? `Reason: ${d.reason}` : '',
          `Case: ${d.case_id}`,
        ]
          .filter(Boolean)
          .join('\n'),
      };
    }
    case 'report_drafted': {
      const d = schemas.report_drafted.parse(data);
      return {
        subject: `${d.report_type} draft ready for review (${d.case_id})`,
        message: [
          `A ${d.report_type} report draft is ready for human review.`,
          d.report_id ? `Report: ${d.report_id}` : '',
          d.valid === undefined ? '' : `Validation: ${d.valid ? 'passed' : 'FAILED'}`,
          `Case: ${d.case_id}`,
        ]
          .filter(Boolean)
          .join('\n'),
      };
    }
    case 'followup_needed': {
      const d = schemas.followup_needed.parse(data);
      return {
        subject: `Follow-up required for case ${d.case_id}`,
        message: [
          `Case ${d.case_id} is missing mandatory information${
            d.reporter ? ` (reporter: ${d.reporter})` : ''
          }.`,
          d.missing.length ? `Missing: ${d.missing.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      };
    }
    default: {
      // Exhaustiveness guard.
      const _never: never = template;
      throw new Error(`unknown template: ${String(_never)}`);
    }
  }
}
