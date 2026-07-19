# Orchestrator (`@pv/orchestrator`)

The lead orchestrator + eight sub-agents + the MCP registry + A2A + the async
queue workers + the thin HTTP API for the dashboard.

## Two orchestration paths

1. **`processCase(caseId)`** (`src/workflow.ts`) — the canonical, deterministic
   sequencer. Runs intake → validation → (medical-coding ‖ duplicate-detection)
   → seriousness → signal-detection → regulatory-reporting → notification,
   updating `ae_cases.status` at each transition and writing every step to
   `agent_task_log`. Used by the CLI, the HTTP API, and the e2e suite.
2. **Claude Agent SDK lead orchestrator** (`src/lead-orchestrator.ts`,
   `ORCHESTRATION_MODE=agent-sdk`) — plans the case and delegates to sub-agents
   via the SDK's Task tool, with the six MCP servers registered. Requires
   `ANTHROPIC_API_KEY` + `@anthropic-ai/claude-agent-sdk`. Same tools, same
   status lifecycle. The deterministic path is primary because it is
   reproducible and testable offline.

## LLM mode

Sub-agents call Claude via `src/llm.ts`. With `ANTHROPIC_API_KEY` set (and
`PV_LLM_MODE` unset or `live`) they use the Claude Messages API (structured
outputs; adaptive thinking for signal detection). Without a key — or with
`PV_LLM_MODE=mock` — they use deterministic, co-located `mock()` functions so the
pipeline, CLI, and e2e suite run offline and reproducibly. Model IDs always come
from `@pv/shared` (`AGENT_MODELS`). Embeddings behave the same way via
`PV_EMBED_MODE` / `VOYAGE_API_KEY` (`src/embeddings.ts`).

## CLI

```bash
# one case, synchronous, verbose
pnpm --filter @pv/orchestrator process-case -- <case_id>

# reset to intake and reprocess (debugging)
pnpm --filter @pv/orchestrator replay-case -- <case_id>

# enqueue onto the async pipeline (RabbitMQ up)
pnpm --filter @pv/orchestrator exec tsx src/cli/enqueue-case.ts <case_id>
```

## HTTP API (default `:7900`)

`GET /health` · `GET /api/cases` · `GET /api/cases/:id` · `GET /api/cases/:id/audit`
· `POST /api/cases/:id/process` · `GET /api/cases/:id/process/stream` (SSE)
· `POST /api/cases/:id/enqueue` · `GET /api/signals` · `GET /api/reports/:id`
· `POST /api/reports/:id/review` (RBAC) · `GET /documents/:id`

## A2A (`src/a2a/`)

- Cards: `GET /.well-known/agent.json`, `GET /a2a/agents/:agent/.well-known/agent.json`
- JSON-RPC 2.0 + SSE: `POST /a2a` (orchestrator), `POST /a2a/agents/:agent`
  (`message/send`, `message/stream`, `tasks/get`, `tasks/cancel`)
- Swap an in-process agent for a remote one per agent:
  `AGENT_TRANSPORT_<AGENT>=a2a` + `A2A_REMOTE_<AGENT>_URL=…` (default in-process).

## Async pipeline (`src/queue/`)

RabbitMQ queues chain the agents: `new_case → case_intaken → case_validated →
case_coded → case_deduped → case_assessed → case_signal_checked → case_reported`,
with a dead-letter queue (`case_dlq`) that logs failures and notifies PV ops.
Run the workers with `pnpm --filter @pv/orchestrator worker`.

## Observability & tracing (`src/observability/`)

**Terminal pipeline logs are always on** — every `processCase()` run (via CLI,
HTTP, SSE, or a RabbitMQ worker step) prints a live, indented trace: a case
banner, one line per agent (`▶`/`✓`/`✗` + latency), nested tool calls (`·`,
latency, ok/fail), nested LLM generations (`~`, model, prompt/completion
tokens, cache-read tokens, `stop_reason`), and A2A hops (`⇄`) when an agent
transport is set to `a2a`. Example:

```
=== [11:13:04] case <id> — process-case ===
  ▶ [11:13:04] agent:intake case=<id> started
    · [11:13:04] tool:get_case 8ms ok
    ~ [11:13:04] llm:completeJson model=claude-sonnet-5 tokens=412/128 stop=end_turn 940ms
  ✓ [11:13:04] agent:intake case=<id> completed 970ms
```

This works regardless of `OBSERVABILITY_DRIVER` — it's a pure terminal feature,
not an external export.

### External backends (opt-in via `OBSERVABILITY_DRIVER`)

| Value | What happens |
| --- | --- |
| `none` (default) | Terminal logs only. |
| `langfuse` | Every case trace, agent span, tool-call event, and LLM generation (incl. token usage) is also sent to Langfuse (`src/observability/langfuse.ts`). Requires `LANGFUSE_PUBLIC_KEY` + `LANGFUSE_SECRET_KEY` (+ optional `LANGFUSE_BASE_URL` for self-hosting). |
| `helicone` | The Anthropic client is pointed at Helicone's proxy (`src/observability/helicone.ts`) with `Helicone-Session-*` headers grouping every LLM call for one case into a single session. Requires `HELICONE_API_KEY`. |
| `both` | Both at once — they don't conflict (one is SDK-based, one is proxy-based). |

Langfuse traces are keyed by `case_id`, so a case that spans multiple process
invocations (RabbitMQ steps, a CLI replay) all append to the **same** trace —
this is Langfuse's documented distributed-tracing pattern, not a limitation.

Context (current case/agent) is carried via `AsyncLocalStorage`
(`src/observability/tracing.ts`), so `llm.ts`, tool dispatch, and A2A calls all
attach to the right span automatically — no agent file needs to thread a
context object through its code.

A refusal (`stop_reason: "refusal"`) is now a distinct, clearly-labeled error
rather than a generic JSON-parse failure — check the terminal trace's `stop=`
field or the Langfuse generation's metadata to tell a safety refusal apart from
a real bug.
