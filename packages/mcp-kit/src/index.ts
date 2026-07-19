/**
 * Minimal, shared toolkit for building MCP servers with a consistent pattern:
 *   - Zod-validated tool inputs
 *   - MCP-compliant structured error responses (never a thrown stack trace)
 *   - the same tool logic is callable in-process (fast, testable) or over MCP
 *
 * The _template server and all six real servers use this. See
 * apps/mcp-servers/_template/README.md for how to add a tool.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z, type ZodObject, type ZodRawShape } from 'zod';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyZodObject = ZodObject<any>;

// Default generic is `any` so a heterogeneous `Record<string, ToolDef>` accepts
// tools with distinct input schemas (handler input is contravariant; `any`
// disables the variance check for storage while defineTool keeps per-tool typing).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface ToolDef<S extends AnyZodObject = any> {
  /** Snake_case tool name exposed to agents/MCP clients. */
  name: string;
  /** Short human-readable title (shown in the MCP inspector). */
  title?: string;
  /** Description the agent uses to decide when to call the tool. Be prescriptive. */
  description: string;
  /** Zod object schema for the tool input. */
  inputSchema: S;
  /** Handler receives validated input and returns a JSON-serializable result. */
  handler: (input: z.infer<S>) => Promise<unknown> | unknown;
}

/** Identity helper that pins the generic so `input` is fully typed in the handler. */
export function defineTool<S extends AnyZodObject>(def: ToolDef<S>): ToolDef<S> {
  return def;
}

export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
  structuredContent?: unknown;
}

function ok(data: unknown): McpToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    structuredContent: data as Record<string, unknown> | undefined,
  };
}

function err(code: string, message: string, details?: unknown): McpToolResult {
  return {
    isError: true,
    content: [
      { type: 'text', text: JSON.stringify({ error: { code, message, details } }, null, 2) },
    ],
  };
}

/**
 * Run a tool with validation + structured error handling. Returns an
 * MCP-compliant result in every case (never throws).
 */
export async function runTool(tool: ToolDef, rawInput: unknown): Promise<McpToolResult> {
  const parsed = tool.inputSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return err('invalid_input', `Invalid input for ${tool.name}`, parsed.error.flatten());
  }
  try {
    const data = await tool.handler(parsed.data);
    return ok(data);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return err('tool_error', message);
  }
}

/**
 * In-process dispatch used by the orchestrator/tests: validates, runs, and
 * returns the raw handler value (throwing a typed error on failure).
 */
export class ToolError extends Error {
  constructor(
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ToolError';
  }
}

export async function dispatch<T = unknown>(
  tools: Record<string, ToolDef>,
  name: string,
  input: unknown,
): Promise<T> {
  const tool = tools[name];
  if (!tool) throw new ToolError('unknown_tool', `No such tool: ${name}`);
  const parsed = tool.inputSchema.safeParse(input ?? {});
  if (!parsed.success) {
    throw new ToolError('invalid_input', `Invalid input for ${name}`, parsed.error.flatten());
  }
  return (await tool.handler(parsed.data)) as T;
}

/** Register a map of tools onto an McpServer. */
export function registerTools(server: McpServer, tools: Record<string, ToolDef>): void {
  for (const tool of Object.values(tools)) {
    server.registerTool(
      tool.name,
      {
        title: tool.title ?? tool.name,
        description: tool.description,
        inputSchema: (tool.inputSchema as AnyZodObject).shape as ZodRawShape,
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (async (args: unknown) => runTool(tool, args)) as any,
    );
  }
}

/** Build an McpServer from metadata + a tool map. */
export function createMcpServer(
  meta: { name: string; version: string },
  tools: Record<string, ToolDef>,
): McpServer {
  const server = new McpServer(meta);
  registerTools(server, tools);
  return server;
}

/** Start a server over stdio (the default local-dev transport). */
export async function startStdio(server: McpServer): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
