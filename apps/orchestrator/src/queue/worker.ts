/**
 * Event-driven pipeline worker. Consumes each pipeline queue, runs the step's
 * sub-agent, updates status, and publishes to the next queue. On any failure the
 * message is routed to the DLQ, where it is logged to agent_task_log and a
 * notification is sent to the PV ops channel.
 *
 * Run: pnpm --filter @pv/orchestrator worker  (RabbitMQ must be up)
 */
import type amqp from 'amqplib';
import { closeDb } from '@pv/shared/db';
import { runTool } from '../mcp-registry.js';
import { runAgentRouted } from '../agents/route.js';
import { initObservability, runCaseTrace, shutdownObservability } from '../observability/index.js';
import { closeConnection, getChannel } from './connection.js';
import { publish } from './producer.js';
import { DLQ, PIPELINE, type CaseMessage, type DlqMessage, type PipelineStep } from './topology.js';

async function handleStep(step: PipelineStep, msg: amqp.ConsumeMessage, ch: amqp.Channel): Promise<void> {
  let caseId = 'unknown';
  try {
    const payload = JSON.parse(msg.content.toString()) as CaseMessage;
    caseId = payload.case_id;

    const inputRequired = await runCaseTrace(caseId, `queue:${step.queue}`, async () => {
      await runTool('update_case_status', {
        case_id: caseId,
        status: step.status,
        agent_name: 'orchestrator',
      });

      const res = await runAgentRouted(step.agent, caseId);
      if (res.state === 'failed') throw new Error(res.error ?? `${step.agent} failed`);

      // Validation off-ramp: missing mandatory fields → stop the chain.
      if (res.stop || res.nextStatus === 'input_required') {
        await runTool('update_case_status', {
          case_id: caseId,
          status: 'input_required',
          agent_name: 'orchestrator',
        });
        return true;
      }

      if (step.next) {
        await publish(step.next, { case_id: caseId });
      } else if (step.terminalStatus) {
        await runTool('update_case_status', {
          case_id: caseId,
          status: step.terminalStatus,
          agent_name: 'orchestrator',
        });
      }
      return false;
    });
    ch.ack(msg);
    if (!inputRequired) {
      console.log(`✓ ${step.agent} ${caseId} → ${step.next ?? step.terminalStatus}`);
    }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    const dlq: DlqMessage = {
      case_id: caseId,
      step: step.queue,
      agent: step.agent,
      error,
      failed_at: new Date().toISOString(),
    };
    await publish(DLQ, dlq).catch(() => {});
    ch.ack(msg); // routed to DLQ explicitly
    console.error(`✗ ${step.agent} ${caseId} → DLQ: ${error}`);
  }
}

async function handleDlq(msg: amqp.ConsumeMessage, ch: amqp.Channel): Promise<void> {
  try {
    const d = JSON.parse(msg.content.toString()) as DlqMessage;
    await runTool('update_case_status', {
      case_id: d.case_id,
      status: 'failed',
      agent_name: 'orchestrator',
      note: `DLQ: ${d.agent} failed at ${d.step}: ${d.error}`,
    }).catch(() => {});
    await runTool('log_agent_action', {
      case_id: d.case_id,
      agent_name: `${d.agent} (dlq)`,
      model_used: null,
      input_summary: `failed at ${d.step}`,
      output_summary: 'routed to dead-letter queue',
      tool_calls: [],
      status: 'error',
      error: d.error,
      latency_ms: null,
    }).catch(() => {});
    // Notify PV ops channel.
    await runTool('notify_slack', {
      channel: '#pv-ops',
      message: `🚨 Case ${d.case_id} failed at ${d.agent} (${d.step}): ${d.error}`,
    }).catch(() => {});
  } finally {
    ch.ack(msg);
  }
}

export async function startWorkers(): Promise<void> {
  initObservability();
  const ch = await getChannel();
  for (const step of PIPELINE) {
    await ch.consume(
      step.queue,
      (msg) => {
        if (msg) void handleStep(step, msg, ch);
      },
      { noAck: false },
    );
  }
  await ch.consume(
    DLQ,
    (msg) => {
      if (msg) void handleDlq(msg, ch);
    },
    { noAck: false },
  );
  console.log(`pv-orchestrator queue workers started (${PIPELINE.length} steps + DLQ)`);
}

if (process.argv[1] && process.argv[1].endsWith('worker.ts')) {
  startWorkers().catch((err) => {
    console.error('worker failed to start:', err);
    process.exit(1);
  });
  const shutdown = async () => {
    await shutdownObservability();
    await closeConnection();
    await closeDb();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
