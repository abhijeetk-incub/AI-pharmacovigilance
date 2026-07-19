import type { AgentName } from '@pv/shared';

export type Transport = 'in-process' | 'a2a';

export interface AgentTransportConfig {
  transport: Transport;
  url?: string;
}

function envKey(name: AgentName): string {
  return name.toUpperCase().replace(/-/g, '_');
}

/**
 * Per-agent transport, controlled by env:
 *   AGENT_TRANSPORT_<AGENT>=a2a  and  A2A_REMOTE_<AGENT>_URL=https://vendor/a2a/agents/x
 * Default is in-process (native sub-agent delegation). Example:
 *   AGENT_TRANSPORT_MEDICAL_CODING=a2a
 *   A2A_REMOTE_MEDICAL_CODING_URL=https://vendor.example/a2a/agents/medical-coding
 */
export function getAgentTransport(name: AgentName): AgentTransportConfig {
  const t = process.env[`AGENT_TRANSPORT_${envKey(name)}`];
  const url = process.env[`A2A_REMOTE_${envKey(name)}_URL`];
  if (t === 'a2a' && url) return { transport: 'a2a', url };
  return { transport: 'in-process' };
}
