/** A2A task lifecycle types (subset of the A2A spec used here). */
export type TaskState =
  | 'submitted'
  | 'working'
  | 'input-required'
  | 'completed'
  | 'failed'
  | 'canceled';

export interface TaskStatus {
  state: TaskState;
  timestamp: string;
}

export interface Artifact {
  artifactId: string;
  name: string;
  parts: Array<{ kind: 'data'; data: unknown } | { kind: 'text'; text: string }>;
}

export interface Task {
  id: string;
  contextId: string;
  kind: 'task';
  status: TaskStatus;
  artifacts: Artifact[];
  history: Array<Record<string, unknown>>;
  error?: string;
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}
