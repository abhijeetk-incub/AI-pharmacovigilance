/**
 * A2A Agent Card generation. Produces the top-level orchestrator card and a card
 * per sub-agent, describing capabilities, skills, and I/O modes. Served at
 * /.well-known/agent.json (orchestrator) and
 * /a2a/agents/:agent/.well-known/agent.json (each sub-agent).
 */
import { AGENTS, WORKFLOW_ORDER, type SubAgentName } from '../agents/index.js';

const PROTOCOL_VERSION = '0.2.0';

export interface AgentSkill {
  id: string;
  name: string;
  description: string;
  tags: string[];
  inputModes: string[];
  outputModes: string[];
}

export interface AgentCard {
  protocolVersion: string;
  name: string;
  description: string;
  url: string;
  version: string;
  provider: { organization: string };
  capabilities: { streaming: boolean; pushNotifications: boolean };
  defaultInputModes: string[];
  defaultOutputModes: string[];
  securitySchemes?: Record<string, unknown>;
  skills: AgentSkill[];
}

const IN = ['application/json', 'text/plain'];
const OUT = ['application/json'];

function skillFor(name: SubAgentName): AgentSkill {
  return {
    id: name,
    name,
    description: AGENTS[name].description,
    tags: ['pharmacovigilance', name],
    inputModes: IN,
    outputModes: OUT,
  };
}

export function buildOrchestratorCard(baseUrl: string): AgentCard {
  return {
    protocolVersion: PROTOCOL_VERSION,
    name: 'PV Orchestrator',
    description:
      'Pharmacovigilance lead orchestrator. Accepts a case_id and drives it through the full AE lifecycle, delegating to eight sub-agents.',
    url: `${baseUrl}/a2a`,
    version: '0.1.0',
    provider: { organization: 'PV Platform' },
    capabilities: { streaming: true, pushNotifications: false },
    defaultInputModes: IN,
    defaultOutputModes: OUT,
    securitySchemes: {
      apiKey: { type: 'apiKey', in: 'header', name: 'x-api-key' },
    },
    skills: WORKFLOW_ORDER.map(skillFor),
  };
}

export function buildAgentCard(baseUrl: string, name: SubAgentName): AgentCard {
  const def = AGENTS[name];
  return {
    protocolVersion: PROTOCOL_VERSION,
    name: `PV ${name} agent`,
    description: def.description,
    url: `${baseUrl}/a2a/agents/${name}`,
    version: '0.1.0',
    provider: { organization: 'PV Platform' },
    capabilities: { streaming: true, pushNotifications: false },
    defaultInputModes: IN,
    defaultOutputModes: OUT,
    skills: [skillFor(name)],
  };
}
