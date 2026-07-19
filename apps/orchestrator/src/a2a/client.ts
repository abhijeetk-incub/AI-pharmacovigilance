/**
 * A2A client wrapper — delegate a task to a REMOTE A2A agent (e.g. a vendor's
 * Medical Coding agent) instead of running it in-process. Uses JSON-RPC
 * `message/send` and returns the completed task's data artifact.
 */
import { randomUUID } from 'node:crypto';

export interface RemoteInvocation {
  state: 'completed' | 'failed';
  output: Record<string, unknown>;
  error?: string;
  latencyMs: number;
}

export async function invokeRemoteAgent(
  url: string,
  caseId: string,
  input: Record<string, unknown>,
): Promise<RemoteInvocation> {
  const started = Date.now();
  const body = {
    jsonrpc: '2.0',
    id: randomUUID(),
    method: 'message/send',
    params: {
      message: {
        role: 'user',
        messageId: randomUUID(),
        parts: [{ kind: 'data', data: { case_id: caseId, input } }],
      },
    },
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`A2A remote agent HTTP ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as {
    error?: { message: string };
    result?: {
      status: { state: string };
      artifacts?: Array<{ parts: Array<{ kind: string; data?: unknown }> }>;
      error?: string;
    };
  };
  if (json.error) throw new Error(`A2A remote error: ${json.error.message}`);
  const task = json.result;
  const dataPart = task?.artifacts?.[0]?.parts?.find((p) => p.kind === 'data');
  return {
    state: task?.status.state === 'completed' ? 'completed' : 'failed',
    output: (dataPart?.data as Record<string, unknown>) ?? {},
    error: task?.error,
    latencyMs: Date.now() - started,
  };
}
