import { langfuseEnabled, flushLangfuse } from './langfuse.js';
import { heliconeEnabled } from './helicone.js';

/** Call once at process startup (server, worker, or CLI). */
export function initObservability(): void {
  const active: string[] = [];
  if (langfuseEnabled()) active.push('langfuse');
  if (heliconeEnabled()) active.push('helicone');
  console.log(
    `[observability] terminal pipeline logs: always on. external backends: ${
      active.length ? active.join(', ') : 'none (set OBSERVABILITY_DRIVER to enable)'
    }`,
  );
}

/** Call before process exit to flush any buffered Langfuse events. */
export async function shutdownObservability(): Promise<void> {
  await flushLangfuse();
}

export * from './tracing.js';
export * from './helicone.js';
export * from './langfuse.js';
