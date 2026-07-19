/**
 * Langfuse integration — SDK-based. We create one Langfuse `trace` per case
 * (keyed by case_id) and attach a `span` per agent invocation, a nested
 * `generation` per LLM call, and `event`s for tool calls. Because Langfuse
 * traces are keyed by ID, multiple separate process invocations (sync
 * pipeline, RabbitMQ workers, CLI replays) can all append to the SAME trace
 * for a case — this is the documented distributed-tracing pattern.
 */
import { Langfuse } from 'langfuse';
import { env } from '@pv/shared';

let client: Langfuse | undefined;

export function langfuseEnabled(): boolean {
  const driver = env.OBSERVABILITY_DRIVER;
  return (
    (driver === 'langfuse' || driver === 'both') &&
    !!env.LANGFUSE_PUBLIC_KEY &&
    !!env.LANGFUSE_SECRET_KEY
  );
}

export function getLangfuse(): Langfuse {
  if (!client) {
    client = new Langfuse({
      publicKey: env.LANGFUSE_PUBLIC_KEY,
      secretKey: env.LANGFUSE_SECRET_KEY,
      baseUrl: env.LANGFUSE_BASE_URL,
    });
  }
  return client;
}

export async function flushLangfuse(): Promise<void> {
  if (client) await client.shutdownAsync();
}

// Derive the SDK's own client/observation types via ReturnType instead of
// importing (possibly renamed) exported type names — resilient to SDK version drift.
export type LangfuseTrace = ReturnType<Langfuse['trace']>;
export type LangfuseSpan = ReturnType<LangfuseTrace['span']>;
