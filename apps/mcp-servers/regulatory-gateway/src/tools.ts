/**
 * regulatory-gateway MCP tools.
 *
 * ⚠️ SAFETY INVARIANT: this server NEVER calls a live regulatory authority API.
 * It only PREPARES and VALIDATES drafts and holds them for human sign-off. All
 * submission is human-gated (see /reports/[id]/review + RBAC).
 */
import { defineTool, type ToolDef } from '@pv/mcp-kit';
import { z } from 'zod';
import { validateE2b } from './validate.js';
import { createSubmission, getSubmission } from './store.js';

const validate_e2b_payload = defineTool({
  name: 'validate_e2b_payload',
  description:
    'Validate a draft report against required E2B(R3) field rules. Returns { valid, missing[], invalid[] }. Pure — no side effects.',
  inputSchema: z.object({ payload: z.record(z.unknown()) }),
  handler: ({ payload }) => validateE2b(payload),
});

const submit_draft_for_review = defineTool({
  name: 'submit_draft_for_review',
  description:
    'Validate a draft and store it as PENDING HUMAN REVIEW. Does NOT submit to any regulator — human sign-off is always required. Returns a submission_id.',
  inputSchema: z.object({
    case_id: z.string().uuid(),
    payload: z.record(z.unknown()),
  }),
  handler: async ({ case_id, payload }) => {
    const validation = validateE2b(payload);
    const rec = await createSubmission(case_id, payload, validation);
    return {
      submission_id: rec.submission_id,
      status: rec.status, // always 'pending_review'
      validation,
      note: 'Stored for human review. This gateway never auto-submits to a regulator.',
    };
  },
});

const get_submission_status = defineTool({
  name: 'get_submission_status',
  description: 'Return the status + validation for a stored draft submission.',
  inputSchema: z.object({ report_id: z.string().uuid() }),
  handler: async ({ report_id }) => {
    const rec = await getSubmission(report_id);
    if (!rec) throw new Error(`submission not found: ${report_id}`);
    return {
      submission_id: rec.submission_id,
      case_id: rec.case_id,
      status: rec.status,
      valid: rec.validation.valid,
      created_at: rec.created_at,
      updated_at: rec.updated_at,
    };
  },
});

export const tools: Record<string, ToolDef> = {
  validate_e2b_payload,
  submit_draft_for_review,
  get_submission_status,
};
