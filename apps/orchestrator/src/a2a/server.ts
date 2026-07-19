/**
 * A2A server: exposes the orchestrator and each sub-agent as A2A-compliant
 * services (JSON-RPC 2.0 + SSE, agent cards). This lets external agents (vendor
 * tools, other teams) call our agents, and lets us swap an in-process agent for
 * a remote one (see client.ts + route.ts). A2A is opt-in per agent; the default
 * runtime is fully in-process.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole } from '../rbac.js';
import { AGENTS, type SubAgentName } from '../agents/index.js';
import { runAgent } from '../agents/runner.js';
import { processCase } from '../workflow.js';
import { runA2ASpan, runCaseTrace } from '../observability/index.js';
import { buildAgentCard, buildOrchestratorCard } from './cards.js';
import type { Artifact, Task, TaskState } from './types.js';

// In-memory task store (a real deployment would persist these).
const tasks = new Map<string, Task>();

function baseUrl(req: FastifyRequest): string {
  const proto = (req.headers['x-forwarded-proto'] as string) ?? 'http';
  return `${proto}://${req.headers.host}`;
}

function isAgentName(x: string): x is SubAgentName {
  return x in AGENTS;
}

/** Pull { case_id, input } from A2A message params (supports several shapes). */
function extractInput(params: Record<string, unknown> | undefined): {
  caseId: string | null;
  input: Record<string, unknown>;
} {
  if (!params) return { caseId: null, input: {} };
  const message = params.message as { parts?: Array<Record<string, unknown>> } | undefined;
  let caseId: string | null = null;
  let input: Record<string, unknown> = {};
  if (message?.parts) {
    for (const part of message.parts) {
      if (part.kind === 'data' && part.data && typeof part.data === 'object') {
        const d = part.data as Record<string, unknown>;
        if (typeof d.case_id === 'string') caseId = d.case_id;
        if (d.input && typeof d.input === 'object') input = d.input as Record<string, unknown>;
      }
      if (part.kind === 'text' && typeof part.text === 'string') {
        const m = part.text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
        if (m && !caseId) caseId = m[0];
      }
    }
  }
  if (!caseId && typeof params.case_id === 'string') caseId = params.case_id;
  const meta = params.metadata as Record<string, unknown> | undefined;
  if (!caseId && meta && typeof meta.case_id === 'string') caseId = meta.case_id;
  return { caseId, input };
}

function makeTask(state: TaskState, artifacts: Artifact[], error?: string): Task {
  return {
    id: randomUUID(),
    contextId: randomUUID(),
    kind: 'task',
    status: { state, timestamp: new Date().toISOString() },
    artifacts,
    history: [],
    error,
  };
}

/** Execute an A2A task (orchestrator or single sub-agent). Optionally stream lifecycle. */
async function executeTask(
  target: 'orchestrator' | SubAgentName,
  params: Record<string, unknown> | undefined,
  onStatus?: (state: TaskState, task: Task | null) => void,
): Promise<Task> {
  const { caseId, input } = extractInput(params);
  if (!caseId) {
    const t = makeTask('failed', [], 'missing case_id in message');
    tasks.set(t.id, t);
    return t;
  }

  onStatus?.('submitted', null);
  onStatus?.('working', null);

  let task: Task;
  if (target === 'orchestrator') {
    const result = await processCase(caseId); // processCase opens its own case trace
    const state: TaskState = result.finalStatus === 'failed' ? 'failed' : 'completed';
    task = makeTask(
      state,
      [{ artifactId: randomUUID(), name: 'process-result', parts: [{ kind: 'data', data: result }] }],
      result.error,
    );
  } else {
    const res = await runCaseTrace(caseId, `a2a:server:${target}`, () =>
      runA2ASpan(`server:${target}`, () => runAgent(AGENTS[target], caseId, input)),
    );
    const state: TaskState = res.state === 'completed' ? 'completed' : 'failed';
    task = makeTask(
      state,
      [{ artifactId: randomUUID(), name: `${target}-result`, parts: [{ kind: 'data', data: res.output }] }],
      res.error ?? undefined,
    );
  }
  tasks.set(task.id, task);
  onStatus?.(task.status.state, task);
  return task;
}

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

async function handleRpc(
  target: 'orchestrator' | SubAgentName,
  req: FastifyRequest,
  reply: FastifyReply,
) {
  const body = req.body as { id?: unknown; method?: string; params?: Record<string, unknown> };
  const { id, method, params } = body ?? {};

  // Optional API-key style auth signalled by the card's securityScheme.
  const role = req.headers['x-pv-role'];
  if (role !== undefined && !isRole(role)) {
    return reply.send(rpcError(id, -32001, 'invalid x-pv-role'));
  }

  if (method === 'message/send') {
    const task = await executeTask(target, params);
    return reply.send({ jsonrpc: '2.0', id: id ?? null, result: task });
  }

  if (method === 'message/stream') {
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    const emit = (event: unknown) =>
      reply.raw.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id: id ?? null, result: event })}\n\n`);
    await executeTask(target, params, (state, task) => {
      emit({
        kind: 'status-update',
        taskId: task?.id,
        status: { state, timestamp: new Date().toISOString() },
        final: state === 'completed' || state === 'failed' || state === 'canceled',
      });
      if (task && (state === 'completed' || state === 'failed')) {
        for (const artifact of task.artifacts) {
          emit({ kind: 'artifact-update', taskId: task.id, artifact });
        }
      }
    });
    reply.raw.write('event: end\ndata: {}\n\n');
    reply.raw.end();
    return reply;
  }

  if (method === 'tasks/get') {
    const taskId = (params?.id as string) ?? '';
    const task = tasks.get(taskId);
    if (!task) return reply.send(rpcError(id, -32602, `task not found: ${taskId}`));
    return reply.send({ jsonrpc: '2.0', id: id ?? null, result: task });
  }

  if (method === 'tasks/cancel') {
    const taskId = (params?.id as string) ?? '';
    const task = tasks.get(taskId);
    if (!task) return reply.send(rpcError(id, -32602, `task not found: ${taskId}`));
    task.status = { state: 'canceled', timestamp: new Date().toISOString() };
    return reply.send({ jsonrpc: '2.0', id: id ?? null, result: task });
  }

  return reply.send(rpcError(id, -32601, `method not found: ${method}`));
}

export function registerA2A(app: FastifyInstance): void {
  // Top-level orchestrator card.
  app.get('/.well-known/agent.json', async (req) => buildOrchestratorCard(baseUrl(req)));

  // Per-agent cards.
  app.get('/a2a/agents/:agent/.well-known/agent.json', async (req, reply) => {
    const { agent } = req.params as { agent: string };
    if (!isAgentName(agent)) return reply.code(404).send({ error: `unknown agent: ${agent}` });
    return buildAgentCard(baseUrl(req), agent);
  });

  // Orchestrator JSON-RPC endpoint.
  app.post('/a2a', async (req, reply) => handleRpc('orchestrator', req, reply));

  // Per-agent JSON-RPC endpoints.
  app.post('/a2a/agents/:agent', async (req, reply) => {
    const { agent } = req.params as { agent: string };
    if (!isAgentName(agent)) return reply.code(404).send({ error: `unknown agent: ${agent}` });
    return handleRpc(agent, req, reply);
  });
}
