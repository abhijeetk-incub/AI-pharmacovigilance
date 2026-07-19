/**
 * Notification Agent (Claude Haiku).
 *
 * Given the completed case + generated report, composes short, role-appropriate
 * notifications using the notifications MCP templating system (structured data,
 * not hand-written prose) and sends them: a "report drafted for review" note to
 * the PV team, plus an escalation for serious/fatal cases.
 */
import { AGENT_MODELS } from '@pv/shared';
import type { AgentContext, AgentDefinition, AgentOutcome } from '../src/agents/types.js';

const PV_TEAM_CHANNEL = '#pv-team';

interface Fields {
  suspect_drug: string | null;
  event_description: string | null;
}
interface Seriousness {
  severity: 'non_serious' | 'serious' | 'fatal';
}
interface Report {
  id: string;
  status: string;
  validation: { valid?: boolean };
}

export const notificationAgent: AgentDefinition = {
  name: 'notification',
  model: AGENT_MODELS.notification,
  description: 'Notify PV team of report drafts and escalate serious cases.',
  systemPrompt:
    'Compose short, role-appropriate notifications using the provided templates. Pass structured data, not prose.',
  allowedTools: ['get_case', 'get_seriousness_assessment', 'get_regulatory_report', 'notify_slack'],
  async run(ctx: AgentContext): Promise<AgentOutcome> {
    const caseRec = await ctx.tool<{ fields: Fields | null }>('get_case', { case_id: ctx.caseId });
    const seriousness = await ctx.tool<Seriousness | null>('get_seriousness_assessment', {
      case_id: ctx.caseId,
    });
    const report = await ctx.tool<Report | null>('get_regulatory_report', { case_id: ctx.caseId });

    const sent: string[] = [];

    // 1. Report-drafted notification to the PV team.
    if (report) {
      await ctx.tool('notify_slack', {
        channel: PV_TEAM_CHANNEL,
        template: 'report_drafted',
        data: {
          case_id: ctx.caseId,
          report_id: report.id,
          report_type: 'E2B(R3)',
          valid: report.validation?.valid ?? false,
        },
      });
      sent.push('report_drafted');
    }

    // 2. Escalation for serious/fatal cases.
    if (seriousness && seriousness.severity !== 'non_serious') {
      await ctx.tool('notify_slack', {
        channel: PV_TEAM_CHANNEL,
        template: 'case_escalated',
        data: {
          case_id: ctx.caseId,
          severity: seriousness.severity,
          drug: caseRec.fields?.suspect_drug ?? undefined,
          event: caseRec.fields?.event_description ?? undefined,
          reason: 'Serious case requires expedited review.',
        },
      });
      sent.push('case_escalated');
    }

    return {
      ok: true,
      output: { notifications_sent: sent },
      summary: `Sent notifications: ${sent.join(', ') || 'none'}.`,
    };
  },
};
