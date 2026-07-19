import { createMcpServer } from '@pv/mcp-kit';
import { tools } from './tools.js';

export const SERVER_META = { name: 'regulatory-gateway', version: '0.1.0' } as const;

export function createServer() {
  return createMcpServer(SERVER_META, tools);
}

export { tools };
