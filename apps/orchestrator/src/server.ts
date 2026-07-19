/**
 * Orchestrator HTTP server (Fastify).
 *
 *  - GET  /health                          liveness + mode info
 *  - GET  /api/cases                       list cases (thin API over pv-database)
 *  - GET  /api/cases/:id                   full case detail (aggregated)
 *  - GET  /api/cases/:id/audit             agent_task_log audit trail
 *  - POST /api/cases/:id/process           run the pipeline (background)
 *  - GET  /api/cases/:id/process/stream    run + stream status via SSE
 *  - GET  /api/signals                     detected safety signals
 *  - GET  /api/reports/:id                 a regulatory report
 *  - POST /api/reports/:id/review          human-gated approve/reject (RBAC)
 *  - GET  /documents/:id                   document retrieval gateway
 *  - A2A endpoints (see src/a2a/server.ts)
 */
import Fastify from 'fastify';
import { closeDb } from '@pv/shared/db';
import { env } from '@pv/shared';
import { runTool } from './mcp-registry.js';
import { llmMode } from './llm.js';
import { processCase } from './workflow.js';
import { can, roleFromHeader } from './rbac.js';
import { registerA2A } from './a2a/server.js';
import { initObservability, shutdownObservability } from './observability/index.js';

export function buildServer() {
  const app = Fastify({ logger: false });

  // --- permissive CORS for local dev (lock down in prod) --------------------
  app.addHook('onRequest', async (req, reply) => {
    reply.header('access-control-allow-origin', '*');
    reply.header('access-control-allow-methods', 'GET,POST,OPTIONS');
    reply.header('access-control-allow-headers', 'content-type,x-pv-role');
    if (req.method === 'OPTIONS') reply.code(204).send();
  });

  // --- health ---------------------------------------------------------------
  app.get('/health', async () => ({
    status: 'ok',
    service: 'pv-orchestrator',
    llm_mode: llmMode(),
    time: new Date().toISOString(),
  }));

  // --- thin read API over pv-database --------------------------------------
  app.get('/api/cases', async (req) => {
    const q = req.query as Record<string, string | undefined>;
    return runTool('list_cases', {
      status: q.status,
      source_channel: q.channel,
      search: q.search,
      limit: q.limit ? Number(q.limit) : 100,
    });
  });

  app.get('/api/cases/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const [caseRec, codes, duplicates, seriousness, report, audit] = await Promise.all([
        runTool('get_case', { case_id: id }),
        runTool('get_medical_codes', { case_id: id }),
        runTool('get_duplicate_links', { case_id: id }),
        runTool('get_seriousness_assessment', { case_id: id }),
        runTool('get_regulatory_report', { case_id: id }).catch(() => null),
        runTool('get_agent_task_log', { case_id: id }),
        runTool('list_case_documents', { case_id: id }).catch(() => ({ documents: [] })),
      ]);
      return { case: caseRec, codes, duplicates, seriousness, report, audit };
    } catch (e) {
      return reply.code(404).send({ error: e instanceof Error ? e.message : String(e) });
    }
  });

  app.get('/api/cases/:id/audit', async (req) => {
    const { id } = req.params as { id: string };
    return runTool('get_agent_task_log', { case_id: id });
  });

  app.get('/api/signals', async () => runTool('list_safety_signals', { limit: 200 }));

  app.get('/api/reports/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const report = await runTool('get_regulatory_report', { report_id: id });
    if (!report) return reply.code(404).send({ error: 'report not found' });
    return report;
  });

  // Human-gated report review (RBAC enforced).
  app.post('/api/reports/:id/review', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { action?: string; notes?: string; reviewer?: string };
    const role = roleFromHeader(req.headers['x-pv-role']);
    const action = body.action;
    const perm =
      action === 'approve'
        ? 'report:approve'
        : action === 'reject'
          ? 'report:reject'
          : action === 'submit'
            ? 'report:submit'
            : null;
    if (!perm) return reply.code(400).send({ error: 'action must be approve|reject|submit' });
    if (!can(role, perm)) {
      return reply.code(403).send({ error: `role "${role ?? 'none'}" cannot ${action} reports` });
    }
    const statusMap = { approve: 'approved', reject: 'rejected', submit: 'submitted' } as const;
    const updated = await runTool('update_report_status', {
      report_id: id,
      status: statusMap[action as keyof typeof statusMap],
      reviewed_by: body.reviewer ?? role,
      review_notes: body.notes,
    });
    return updated;
  });

  // --- process a case (background) -----------------------------------------
  app.post('/api/cases/:id/process', async (req, reply) => {
    const { id } = req.params as { id: string };
    const role = roleFromHeader(req.headers['x-pv-role']);
    if (role && !can(role, 'case:process')) {
      return reply.code(403).send({ error: `role "${role}" cannot process cases` });
    }
    void processCase(id).catch((e) => console.error(`processCase(${id}) failed:`, e));
    return reply.code(202).send({ accepted: true, case_id: id });
  });

  // --- enqueue a case onto the async RabbitMQ pipeline ---------------------
  app.post('/api/cases/:id/enqueue', async (req, reply) => {
    const { id } = req.params as { id: string };
    const role = roleFromHeader(req.headers['x-pv-role']);
    if (role && !can(role, 'case:process')) {
      return reply.code(403).send({ error: `role "${role}" cannot process cases` });
    }
    try {
      const { publishNewCase } = await import('./queue/producer.js');
      await publishNewCase(id);
      return reply.code(202).send({ enqueued: true, case_id: id });
    } catch (e) {
      return reply.code(503).send({ error: `queue unavailable: ${e instanceof Error ? e.message : e}` });
    }
  });

  // --- process + stream status via SSE -------------------------------------
  app.get('/api/cases/:id/process/stream', async (req, reply) => {
    const { id } = req.params as { id: string };
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
      'access-control-allow-origin': '*',
    });
    const send = (e: unknown) => reply.raw.write(`data: ${JSON.stringify(e)}\n\n`);
    await processCase(id, { onEvent: send });
    reply.raw.write('event: end\ndata: {}\n\n');
    reply.raw.end();
  });

  // --- document retrieval gateway ------------------------------------------
  app.get('/documents/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const doc = await runTool<{
        metadata: { mime_type: string; filename: string };
        inline: boolean;
        content_base64?: string | null;
        url?: string;
      }>('get_document', { document_id: id });
      if (doc.inline && doc.content_base64) {
        reply.header('content-type', doc.metadata.mime_type);
        reply.header('content-disposition', `inline; filename="${doc.metadata.filename}"`);
        return reply.send(Buffer.from(doc.content_base64, 'base64'));
      }
      return { url: doc.url, metadata: doc.metadata };
    } catch (e) {
      return reply.code(404).send({ error: e instanceof Error ? e.message : String(e) });
    }
  });

  // --- A2A interoperability (Phase 5) --------------------------------------
  registerA2A(app);

  return app;
}

async function main(): Promise<void> {
  initObservability();
  const app = buildServer();
  const port = env.ORCHESTRATOR_PORT;
  await app.listen({ port, host: '0.0.0.0' });
  console.log(`pv-orchestrator listening on :${port} (LLM mode: ${llmMode()})`);

  const shutdown = async () => {
    await shutdownObservability();
    await app.close();
    await closeDb();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// Run when invoked directly.
if (process.argv[1] && process.argv[1].endsWith('server.ts')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
