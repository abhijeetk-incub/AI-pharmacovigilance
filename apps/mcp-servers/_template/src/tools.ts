/**
 * Tool definitions for this MCP server. Each tool is defined with a Zod input
 * schema and a handler. Keep the LOGIC here (pure, in-process callable); the
 * server (server.ts) is a thin MCP wrapper, and the orchestrator can import and
 * call these directly for fast, testable in-process execution.
 *
 * To add a tool: define it with `defineTool`, then add it to the exported map.
 */
import { defineTool, type ToolDef } from '@pv/mcp-kit';
import { z } from 'zod';

/** Example tool: echoes and transforms text. Replace with real tools. */
const echo = defineTool({
  name: 'echo',
  title: 'Echo',
  description: 'Return the given text, optionally upper-cased. Example tool for the template.',
  inputSchema: z.object({
    text: z.string().min(1).describe('Text to echo back'),
    uppercase: z.boolean().default(false).describe('Upper-case the text'),
  }),
  handler: ({ text, uppercase }) => {
    // Throwing here is fine — runTool()/dispatch() convert it to a structured
    // MCP error response. Demonstrate a validation-style guard:
    if (text.trim().length === 0) {
      throw new Error('text must not be blank');
    }
    return { result: uppercase ? text.toUpperCase() : text, length: text.length };
  },
});

/** The exported tool map. Keys are the tool names. */
export const tools: Record<string, ToolDef> = {
  echo,
};
