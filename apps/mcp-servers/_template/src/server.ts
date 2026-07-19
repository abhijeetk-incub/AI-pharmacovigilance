import { createMcpServer } from '@pv/mcp-kit';
import { tools } from './tools.js';

export const SERVER_META = { name: 'pv-mcp-template', version: '0.1.0' } as const;

/** Build the MCP server instance (reused by main.ts and by tests). */
export function createServer() {
  return createMcpServer(SERVER_META, tools);
}

export { tools };
