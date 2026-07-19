/**
 * Central MCP registry. Imports every MCP server's tool map (single source of
 * truth for tool logic) and exposes them three ways:
 *   1. in-process dispatch  — fast, deterministic, used by processCase + tests
 *   2. Anthropic tool defs  — for agents that use Messages-API tool use
 *   3. stdio server configs — for the Claude Agent SDK lead-orchestrator path
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dispatch, type ToolDef } from '@pv/mcp-kit';
import { tools as pvDatabase } from '@pv/mcp-pv-database/tools';
import { tools as terminology } from '@pv/mcp-terminology/tools';
import { tools as emailIngestion } from '@pv/mcp-email-ingestion/tools';
import { tools as documentStorage } from '@pv/mcp-document-storage/tools';
import { tools as regulatoryGateway } from '@pv/mcp-regulatory-gateway/tools';
import { tools as notifications } from '@pv/mcp-notifications/tools';
import { zodToJsonSchema } from 'zod-to-json-schema';

export const MCP_SERVERS = {
  'pv-database': pvDatabase,
  terminology,
  'email-ingestion': emailIngestion,
  'document-storage': documentStorage,
  'regulatory-gateway': regulatoryGateway,
  notifications,
} as const;

export type ServerName = keyof typeof MCP_SERVERS;

interface RegisteredTool {
  server: ServerName;
  def: ToolDef;
}

const TOOLS: Record<string, RegisteredTool> = {};
for (const [server, tools] of Object.entries(MCP_SERVERS) as [ServerName, Record<string, ToolDef>][]) {
  for (const [name, def] of Object.entries(tools)) {
    if (TOOLS[name]) {
      throw new Error(`Duplicate tool name across MCP servers: ${name}`);
    }
    TOOLS[name] = { server, def };
  }
}

export function toolServer(name: string): ServerName | null {
  return TOOLS[name]?.server ?? null;
}

/** Run a tool by name (in-process). Throws ToolError on failure. */
export async function runTool<T = unknown>(name: string, input: unknown): Promise<T> {
  const entry = TOOLS[name];
  if (!entry) throw new Error(`unknown tool: ${name}`);
  return dispatch<T>(MCP_SERVERS[entry.server] as Record<string, ToolDef>, name, input);
}

/** Anthropic Messages-API tool definitions for the given tool names. */
export function anthropicToolDefs(names: readonly string[]) {
  return names.map((name) => {
    const entry = TOOLS[name];
    if (!entry) throw new Error(`unknown tool: ${name}`);
    const jsonSchema = zodToJsonSchema(entry.def.inputSchema, { target: 'openApi3' }) as Record<
      string,
      unknown
    >;
    return {
      name,
      description: entry.def.description,
      input_schema: {
        type: 'object' as const,
        properties: (jsonSchema.properties as Record<string, unknown>) ?? {},
        required: (jsonSchema.required as string[]) ?? [],
      },
    };
  });
}

// --- stdio configs for the Claude Agent SDK lead-orchestrator path -----------
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../');

function serverMainPath(pkgDir: string): string {
  return resolve(repoRoot, 'apps/mcp-servers', pkgDir, 'src/main.ts');
}

/** Config the Claude Agent SDK consumes to launch MCP servers over stdio. */
export function stdioMcpConfigs(): Record<string, { command: string; args: string[] }> {
  return {
    'pv-database': { command: 'tsx', args: [serverMainPath('pv-database')] },
    terminology: { command: 'tsx', args: [serverMainPath('terminology')] },
    'email-ingestion': { command: 'tsx', args: [serverMainPath('email-ingestion')] },
    'document-storage': { command: 'tsx', args: [serverMainPath('document-storage')] },
    'regulatory-gateway': { command: 'tsx', args: [serverMainPath('regulatory-gateway')] },
    notifications: { command: 'tsx', args: [serverMainPath('notifications')] },
  };
}
