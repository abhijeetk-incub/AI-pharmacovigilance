/**
 * email-ingestion MCP tools. Provider is behind an interface (mock file-backed
 * for dev; Gmail / MS Graph in prod). See providers/.
 */
import { defineTool, type ToolDef } from '@pv/mcp-kit';
import { z } from 'zod';
import { getEmailProvider } from './providers/index.js';

const fetch_unread_ae_emails = defineTool({
  name: 'fetch_unread_ae_emails',
  description:
    'Pull unread emails from a mailbox that match AE-report criteria (subject/body keywords + sender allowlist). Only the most recent `limit` unread messages are inspected — real inboxes can have thousands of unread messages, so this bounds the work.',
  inputSchema: z.object({
    mailbox: z.string().default('pv-intake'),
    limit: z.number().int().min(1).max(200).default(20),
  }),
  handler: async ({ mailbox, limit }) => {
    const messages = await getEmailProvider().fetchUnreadAeEmails(mailbox, limit);
    return { count: messages.length, messages };
  },
});

const mark_email_processed = defineTool({
  name: 'mark_email_processed',
  description: 'Mark an email as processed so it is not re-ingested.',
  inputSchema: z.object({ email_id: z.string().min(1) }),
  handler: async ({ email_id }) => getEmailProvider().markProcessed(email_id),
});

const send_followup_email = defineTool({
  name: 'send_followup_email',
  description:
    'Send a follow-up email to a reporter requesting missing ICSR info (used by the Validation Agent).',
  inputSchema: z.object({
    to: z.string().email(),
    case_id: z.string().uuid(),
    questions: z.array(z.string().min(1)).min(1),
  }),
  handler: async ({ to, case_id, questions }) => {
    const body = [
      'Thank you for your adverse event report. To complete the case we need a few details:',
      '',
      ...questions.map((q, i) => `${i + 1}. ${q}`),
      '',
      `Please reply to this email; your report reference is ${case_id}.`,
    ].join('\n');
    const res = await getEmailProvider().send({
      to,
      subject: `Follow-up on your adverse event report (${case_id})`,
      body,
      meta: { case_id, kind: 'followup' },
    });
    return { sent: true, message_id: res.id, questions_count: questions.length };
  },
});

const send_notification_email = defineTool({
  name: 'send_notification_email',
  description: 'Send a general notification email (used by the Notification Agent).',
  inputSchema: z.object({
    to: z.string().email(),
    subject: z.string().min(1),
    body: z.string().min(1),
  }),
  handler: async ({ to, subject, body }) => {
    const res = await getEmailProvider().send({ to, subject, body, meta: { kind: 'notification' } });
    return { sent: true, message_id: res.id };
  },
});

export const tools: Record<string, ToolDef> = {
  fetch_unread_ae_emails,
  mark_email_processed,
  send_followup_email,
  send_notification_email,
};
