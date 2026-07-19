#!/usr/bin/env tsx
/** Standalone entrypoint: run this MCP server over stdio. */
import { startStdio } from '@pv/mcp-kit';
import { createServer } from './server.js';

async function main(): Promise<void> {
  const server = createServer();
  await startStdio(server);
}

main().catch((err) => {
  // stderr only — stdout is the MCP transport.
  console.error('[pv-mcp-template] fatal:', err);
  process.exit(1);
});
