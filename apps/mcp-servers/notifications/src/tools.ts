/**
 * notifications MCP tools. Slack / Teams / SMS / email with a structured
 * templating system. For local dev the driver is `log` (append to an outbox
 * file + console). Real transports plug in behind NOTIFICATION_DRIVER.
 */
import { appendFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { defineTool, dispatch, type ToolDef } from '@pv/mcp-kit';
import { env } from '@pv/shared';
import { tools as emailTools } from '@pv/mcp-email-ingestion/tools';
import { z } from 'zod';
import { TEMPLATE_NAMES, render, type TemplateName } from './templates.js';

const OUTBOX = resolve('./.outbox/notifications.json');

async function record(channel: string, target: string, subject: string, message: string) {
  const entry = { channel, target, subject, message, at: new Date().toISOString() };
  // eslint-disable-next-line no-console
  console.error(`[notify:${channel}] -> ${target}: ${subject}`);
  if (env.NOTIFICATION_DRIVER === 'log') {
    await mkdir(dirname(OUTBOX), { recursive: true });
    await appendFile(OUTBOX, JSON.stringify(entry) + '\n', 'utf8');
  }
  // slack/teams/twilio drivers would POST here; kept as a clear seam.
  return entry;
}

/** Shared input: either a raw message, or a template + data. */
const templated = z.object({
  message: z.string().optional(),
  template: z.enum(TEMPLATE_NAMES).optional(),
  data: z.record(z.unknown()).optional(),
});

function resolveMessage(input: z.infer<typeof templated>, fallbackSubject: string) {
  if (input.template) {
    const r = render(input.template as TemplateName, input.data ?? {});
    return r;
  }
  if (input.message) return { subject: fallbackSubject, message: input.message };
  throw new Error('provide either `message` or `template`+`data`');
}

const notify_slack = defineTool({
  name: 'notify_slack',
  description: 'Send a Slack message to a channel. Provide `message`, or `template`+`data`.',
  inputSchema: templated.extend({ channel: z.string().min(1) }),
  handler: async (input) => {
    const { subject, message } = resolveMessage(input, `Notification for ${input.channel}`);
    return record('slack', input.channel, subject, message);
  },
});

const notify_teams = defineTool({
  name: 'notify_teams',
  description: 'Send a Microsoft Teams message via an incoming-webhook URL.',
  inputSchema: templated.extend({ webhook_url: z.string().url() }),
  handler: async (input) => {
    const { subject, message } = resolveMessage(input, 'Teams notification');
    return record('teams', input.webhook_url, subject, message);
  },
});

const notify_sms = defineTool({
  name: 'notify_sms',
  description: 'Send an SMS. Stubbed (log-only) for local dev; wire Twilio for prod.',
  inputSchema: templated.extend({ phone_number: z.string().min(5) }),
  handler: async (input) => {
    const { subject, message } = resolveMessage(input, 'SMS');
    return record('sms', input.phone_number, subject, message);
  },
});

const notify_email = defineTool({
  name: 'notify_email',
  description:
    'Send an email notification. Delegates to the email-ingestion send_notification_email tool.',
  inputSchema: templated.extend({
    to: z.string().email(),
    subject: z.string().optional(),
  }),
  handler: async (input) => {
    const rendered = resolveMessage(input, input.subject ?? 'PV notification');
    const subject = input.subject ?? rendered.subject;
    const res = await dispatch(emailTools, 'send_notification_email', {
      to: input.to,
      subject,
      body: rendered.message,
    });
    await record('email', input.to, subject, rendered.message);
    return { sent: true, delegate_result: res };
  },
});

export const tools: Record<string, ToolDef> = {
  notify_slack,
  notify_teams,
  notify_sms,
  notify_email,
};
