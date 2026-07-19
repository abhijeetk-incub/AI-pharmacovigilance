/**
 * Core tracing: one "case trace" per case run, one "agent span" per sub-agent
 * invocation, nested tool-call events and LLM generations underneath. Terminal
 * logging is ALWAYS on (this is the "pipeline logs on the terminal" feature);
 * exporting to Langfuse/Helicone is additionally opt-in via OBSERVABILITY_DRIVER.
 *
 * Context (current case_id / agent name / Langfuse handles) is carried via
 * AsyncLocalStorage so deeply-nested code (llm.ts, tool dispatch, A2A calls)
 * can attach to the right trace/span WITHOUT every agent file threading a
 * context object through every function call.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { getLangfuse, langfuseEnabled, type LangfuseSpan, type LangfuseTrace } from './langfuse.js';

interface TraceContext {
  caseId: string;
  agentName?: string;
  langfuseTrace?: LangfuseTrace;
  langfuseSpan?: LangfuseSpan;
}

const als = new AsyncLocalStorage<TraceContext>();

function timeLabel(): string {
  return new Date().toISOString().slice(11, 23);
}

/** One case trace. Safe to call multiple times for the same case_id (e.g. once
 * per RabbitMQ step, or a CLI replay) — Langfuse appends to the same trace ID;
 * nested calls for the SAME case_id just run inline without re-wrapping. */
export async function runCaseTrace<T>(
  caseId: string,
  label: string,
  fn: () => Promise<T>,
): Promise<T> {
  const existing = als.getStore();
  if (existing?.caseId === caseId) return fn();

  let langfuseTrace: LangfuseTrace | undefined;
  if (langfuseEnabled()) {
    langfuseTrace = getLangfuse().trace({
      id: caseId,
      name: label,
      metadata: { source: 'pv-orchestrator' },
    });
  }

  console.log(`\n=== [${timeLabel()}] case ${caseId} — ${label} ===`);
  const t0 = Date.now();
  try {
    const result = await als.run({ caseId, langfuseTrace }, fn);
    console.log(`=== [${timeLabel()}] case ${caseId} done in ${Date.now() - t0}ms ===\n`);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.log(`=== [${timeLabel()}] case ${caseId} FAILED after ${Date.now() - t0}ms: ${message} ===\n`);
    throw err;
  }
}

/** One span per sub-agent invocation. Must run inside runCaseTrace(). */
export async function runAgentSpan<T>(agentName: string, fn: () => Promise<T>): Promise<T> {
  const ctx = als.getStore();
  const caseId = ctx?.caseId ?? 'unknown';

  const span = ctx?.langfuseTrace?.span({ name: `agent:${agentName}` });

  console.log(`  ▶ [${timeLabel()}] agent:${agentName} case=${caseId} started`);
  const t0 = Date.now();
  try {
    const result = await als.run({ ...(ctx ?? { caseId }), agentName, langfuseSpan: span }, fn);
    const ms = Date.now() - t0;
    console.log(`  ✓ [${timeLabel()}] agent:${agentName} case=${caseId} completed ${ms}ms`);
    span?.end({ output: { status: 'ok' } });
    return result;
  } catch (err) {
    const ms = Date.now() - t0;
    const message = err instanceof Error ? err.message : String(err);
    console.log(`  ✗ [${timeLabel()}] agent:${agentName} case=${caseId} FAILED ${ms}ms: ${message}`);
    span?.end({ output: { status: 'error', error: message }, level: 'ERROR' });
    throw err;
  }
}

/** One span per A2A hop (server-side dispatch or client-side remote call). */
export async function runA2ASpan<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const ctx = als.getStore();
  const caseId = ctx?.caseId ?? 'unknown';
  const span = ctx?.langfuseTrace?.span({ name: `a2a:${label}` });

  console.log(`  ⇄ [${timeLabel()}] a2a:${label} case=${caseId} started`);
  const t0 = Date.now();
  try {
    const result = await fn();
    console.log(`  ⇄ [${timeLabel()}] a2a:${label} case=${caseId} completed ${Date.now() - t0}ms`);
    span?.end({ output: { status: 'ok' } });
    return result;
  } catch (err) {
    console.log(`  ⇄ [${timeLabel()}] a2a:${label} case=${caseId} FAILED ${Date.now() - t0}ms`);
    span?.end({ output: { status: 'error' }, level: 'ERROR' });
    throw err;
  }
}

/** A tool call within the current agent span. */
export function recordToolCall(name: string, ok: boolean, latencyMs: number): void {
  const ctx = als.getStore();
  console.log(
    `    ${ok ? '·' : '✗'} [${timeLabel()}] tool:${name} ${latencyMs}ms ${ok ? 'ok' : 'FAILED'}`,
  );
  (ctx?.langfuseSpan ?? ctx?.langfuseTrace)?.event({
    name: `tool:${name}`,
    output: { ok, latencyMs },
  });
}

export interface GenerationDetails {
  /** Which llm.ts call this was (e.g. "completeJson"). */
  name: string;
  model: string;
  promptTokens?: number;
  completionTokens?: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
  stopReason?: string;
  requestId?: string;
  latencyMs: number;
  /**
   * The system/user messages actually sent, and the completion actually
   * returned. Callers (llm.ts) MUST redact these before passing them in —
   * this function does not redact, since it has no way to know what's safe.
   */
  input?: unknown;
  output?: unknown;
}

/** One LLM call (real or mock) within the current agent span. */
export function recordGeneration(details: GenerationDetails): void {
  const ctx = als.getStore();
  const summary = [
    `tokens=${details.promptTokens ?? '?'}/${details.completionTokens ?? '?'}`,
    details.cacheReadTokens ? `cacheRead=${details.cacheReadTokens}` : null,
    `stop=${details.stopReason ?? '?'}`,
    `${details.latencyMs}ms`,
  ]
    .filter(Boolean)
    .join(' ');
  console.log(`    ~ [${timeLabel()}] llm:${details.name} model=${details.model} ${summary}`);

  const parent = ctx?.langfuseSpan ?? ctx?.langfuseTrace;
  parent
    ?.generation({
      name: details.name,
      model: details.model,
      input: details.input,
      output: details.output,
      usage: { input: details.promptTokens, output: details.completionTokens, unit: 'TOKENS' },
      metadata: {
        stopReason: details.stopReason,
        requestId: details.requestId,
        cacheReadTokens: details.cacheReadTokens,
        cacheCreationTokens: details.cacheCreationTokens,
      },
    })
    .end();
}

export function currentCaseId(): string | undefined {
  return als.getStore()?.caseId;
}

export function currentAgentName(): string | undefined {
  return als.getStore()?.agentName;
}
