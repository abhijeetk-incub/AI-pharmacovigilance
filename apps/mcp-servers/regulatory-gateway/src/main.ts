#!/usr/bin/env tsx
import { startStdio } from '@pv/mcp-kit';
import { createServer } from './server.js';

async function main(): Promise<void> {
  await startStdio(createServer());
}

main().catch((err) => {
  console.error('[regulatory-gateway] fatal:', err);
  process.exit(1);
});
