# MCP server template (`@pv/mcp-template`)

Reference implementation of an MCP server for this platform. **Copy this folder**
to create a new server. Minimal and well-commented by design.

## Structure

| File            | Purpose                                                              |
| --------------- | ------------------------------------------------------------------- |
| `src/tools.ts`  | Tool definitions + logic (pure functions, Zod-validated inputs).    |
| `src/server.ts` | Builds the `McpServer` from the tool map (`createServer()`).        |
| `src/main.ts`   | Standalone entrypoint — runs the server over stdio.                 |

The tool *logic* lives in `tools.ts` so it can be called two ways:

1. **Over MCP** — `main.ts` runs it over stdio; agents call tools via the protocol.
2. **In-process** — the orchestrator/tests import `tools` and use
   `dispatch(tools, name, input)` from `@pv/mcp-kit` for fast, deterministic calls.

## Adding a tool

1. In `src/tools.ts`, define it:

   ```ts
   const myTool = defineTool({
     name: 'do_thing',
     description: 'Prescriptive: call this when …',
     inputSchema: z.object({ id: z.string().uuid() }),
     handler: async ({ id }) => {
       // ... logic; throw on error — it becomes a structured MCP error response
       return { ok: true };
     },
   });
   ```

2. Add it to the exported `tools` map: `export const tools = { echo, myTool };`
3. That's it — `createServer()` registers everything and error handling is
   automatic (`runTool` in `@pv/mcp-kit` catches throws and returns MCP-compliant
   error content).

## Rules (enforced by review — see root `CLAUDE.md` / `SECURITY.md`)

- **Validate every input with Zod.** No unchecked `any`.
- **Least privilege.** A tool must do only its stated job.
- **Never build SQL by string interpolation.** Use the `@pv/shared` Drizzle
  query layer or parameterized `sql` templates.
- **Redact PHI/PII** before logging or before any external (non-Claude) call.

## Run standalone / test with the MCP inspector

```bash
# stdio server
pnpm --filter @pv/mcp-template start

# MCP inspector (interactive tool testing)
npx @modelcontextprotocol/inspector tsx apps/mcp-servers/_template/src/main.ts
```
