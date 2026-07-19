# CLAUDE.md — Pharmacovigilance Multi-Agent Platform

Persistent context for anyone (human or AI) working in this repo. Read this
before adding an agent, an MCP server, or touching the data model.

---

## 1. Project purpose

An AI-assisted **pharmacovigilance (PV)** platform that ingests adverse-event
(AE) reports from multiple channels (email, portal, voice transcript, PDF,
chat), turns them into structured **ICSR**-style cases, and drives them through
the PV lifecycle: intake → validation → medical coding → duplicate detection →
seriousness assessment → signal detection → regulatory reporting → notification.

Every automated step is **human-augmented, not human-replacing**:

- Regulatory reports are **never** auto-submitted to a health authority. Every
  draft is human-gated (see `regulatory-gateway` MCP server + `/reports/[id]/review`).
- Low-confidence medical codes and serious classifications are flagged for
  human review rather than silently accepted.
- Everything an agent does is written to an **audit trail** (`agent_task_log`).

This is a demonstration/reference architecture. It is **not** a validated
GxP system and must not be used with real patient data until the compliance
work in `SECURITY.md` is completed.

---

## 2. Architecture

```
                         ┌─────────────────────────────────────────┐
   AE report sources     │            apps/orchestrator             │
   (email/portal/voice/  │   Claude Agent SDK "lead orchestrator"   │
    pdf/chat)            │  plans the case, delegates to sub-agents │
        │                └───────────────┬─────────────────────────┘
        │  new_case                      │ Task tool / A2A
        ▼                                ▼
   ┌──────────┐        ┌──────────────────────────────────────────┐
   │ RabbitMQ │◀──────▶│  8 sub-agents (apps/orchestrator/agents)  │
   │  queues  │ chain  │  intake · validation · medical-coding ·   │
   └──────────┘        │  duplicate-detection · seriousness ·      │
                       │  signal-detection · regulatory-reporting ·│
                       │  notification                             │
                       └───────────────┬──────────────────────────┘
                                       │ MCP tool calls (stdio/http)
                                       ▼
   ┌───────────────────────────────────────────────────────────────────────┐
   │                        MCP tool layer (6 servers)                       │
   │  pv-database · email-ingestion · terminology · document-storage ·       │
   │  regulatory-gateway · notifications                                     │
   └───────────────┬───────────────────────────────────────────────────────┘
                   ▼
   ┌──────────────────────────────┐   ┌──────────────────────────────────────┐
   │ PostgreSQL + pgvector        │   │ A2A interop (Phase 5)                  │
   │ ae_cases, ae_case_fields,    │   │ /.well-known/agent.json per agent,     │
   │ medical_codes, ...           │   │ JSON-RPC 2.0 + SSE task endpoint,      │
   │ case_embeddings (vector)     │   │ remote-agent client wrapper            │
   └──────────────────────────────┘   └──────────────────────────────────────┘
```

Four layers, decoupled:

1. **Orchestrator** (`apps/orchestrator`) — a Claude Agent SDK lead agent that
   receives a `case_id`, plans the sequence, and delegates to sub-agents. The
   canonical entrypoint is `processCase(caseId)`.
2. **Sub-agents** (`apps/orchestrator/agents/*`) — one Claude-backed agent per
   lifecycle step. Each has a system prompt, a model, and a whitelisted set of
   MCP tools. Agents call tools; they do not touch the DB directly.
3. **MCP tool layer** (`apps/mcp-servers/*`) — six MCP servers expose narrow,
   Zod-validated tools. This is the ONLY place that talks to Postgres, email,
   dictionaries, storage, the regulatory gateway, and notification channels.
4. **A2A interop** (`apps/orchestrator/a2a`) — any sub-agent can optionally run
   as a standalone A2A service and be swapped for a remote/vendor agent via a
   per-agent config flag. Default is fully in-process.

**Async pipeline (Phase 6):** in production the steps are chained via RabbitMQ
queues (`new_case`, `case_validated`, …) with a dead-letter queue. The
synchronous `processCase()` path is kept for local testing/debugging.

### Model assignment per agent

Model IDs are centralized in `packages/shared/src/models.ts`. Assignments
follow the spec (mapped to current model IDs):

| Agent                 | Model tier | Model ID (`packages/shared/src/models.ts`) |
| --------------------- | ---------- | ------------------------------------------ |
| lead orchestrator     | Opus       | `claude-opus-4-8`                          |
| intake                | Sonnet     | `claude-sonnet-5`                          |
| validation            | Haiku      | `claude-haiku-4-5`                         |
| medical-coding        | Sonnet     | `claude-sonnet-5`                          |
| duplicate-detection   | Haiku      | `claude-haiku-4-5` + Voyage embeddings     |
| seriousness           | Opus       | `claude-opus-4-8`                          |
| signal-detection      | Opus       | `claude-opus-4-8` + extended thinking      |
| regulatory-reporting  | Opus       | `claude-opus-4-8` + citations + JSON schema|
| notification          | Haiku      | `claude-haiku-4-5`                         |

> Model IDs move fast. Never hardcode a model string in an agent — import from
> `@pv/shared` (`MODELS`). See `packages/shared/src/models.ts` for the mapping
> and the reasoning (Opus for safety-critical judgment, Haiku for cheap/fast
> classification, Sonnet for extraction/tool-use).

---

## 3. AE case data model

Full schema in `infra/db/schema.sql`; typed models + Zod schemas in
`packages/shared/src/schema/`. Summary:

- **`ae_cases`** — one row per case. `source_channel`, `raw_input`,
  `structured_payload` (jsonb), `status` (see lifecycle below), timestamps.
- **`ae_case_fields`** — normalized ICSR fields for a case (patient, reporter,
  suspect drug, event, onset date, outcome).
- **`medical_codes`** — MedDRA / WHO-DD codes per case, with `coded_by_agent`
  and `confidence`.
- **`duplicate_links`** — pairwise duplicate candidates with `similarity_score`
  and review `status`.
- **`seriousness_assessments`** — severity + seriousness criteria (jsonb) +
  rationale.
- **`safety_signals`** — detected signals with `related_case_ids[]`.
- **`regulatory_reports`** — E2B(R3) draft payload + citations (jsonb) + status.
- **`agent_task_log`** — the audit trail: every sub-agent invocation with model
  used, tool calls, latency.
- **`case_embeddings`** — `vector(1024)` (pgvector) for duplicate detection.

### Case status lifecycle (`ae_case_status`)

```
intake → validating → coding → duplicate_check → seriousness
       → signal_review → reporting → notified → closed
```

Plus off-ramps: `input_required` (validation needs more info from the reporter)
and `failed` (an agent step errored; routed to the DLQ). The canonical list and
allowed transitions live in `packages/shared/src/schema/case-status.ts`.

---

## 4. Conventions

### Adding a new MCP server

1. Copy `apps/mcp-servers/_template` to `apps/mcp-servers/<name>`.
2. Rename the package (`@pv/mcp-<name>`), set a port in `.env.example`.
3. Define each tool in `src/tools/` with a **Zod input schema** and a handler
   that returns a structured result. Use `defineTool()` from the template.
4. Register tools in `src/server.ts`. Wrap every handler with `withToolErrors()`
   so failures become MCP-compliant error responses, never thrown stack traces.
5. **Never** build SQL by string interpolation. Use the `@pv/shared` Drizzle
   query layer or parameterized `sql` templates. Least privilege: a tool must
   do only its stated job (see the audit checklist in `SECURITY.md`).
6. Add a README documenting each tool + how to run it with the MCP inspector.
7. Register the server in `apps/orchestrator/src/mcp-registry.ts`.

### Adding a new sub-agent

1. Add the model to `packages/shared/src/models.ts` if a new tier is needed.
2. Create `apps/orchestrator/agents/<name>.ts` exporting an `AgentDefinition`
   (`name`, `model`, `systemPrompt`, `allowedTools`, `run(ctx)`).
3. Register it in `apps/orchestrator/src/agents/index.ts` and slot it into the
   workflow in `apps/orchestrator/src/workflow.ts`.
4. Every `run()` MUST call `logAgentAction(...)` (→ `agent_task_log`) with the
   model used, a redacted input/output summary, tool calls, and latency.
5. Feed only **de-identified** text to any non-Claude third party (embeddings).
   Use `redactPhi()` from `@pv/shared`.
6. Add A2A support by exporting the agent's card fragment; the A2A layer builds
   `/.well-known/agent.json` automatically.
7. Add unit tests using the seed cases (`packages/shared/src/seed/`).

### General

- **TypeScript strict** everywhere (`tsconfig.base.json`). No `any` without a
  comment explaining why.
- Shared types come from `@pv/shared`. Do not redefine a case/field/task shape
  locally.
- Secrets only via env (`.env`, never committed). See `.env.example`.
- Redact PHI/PII before logging or before any external (non-Claude) call.
- Human sign-off is mandatory for regulatory submission — enforced in code
  (`regulatory-gateway`) and UI (`/reports/[id]/review`) and RBAC.

---

## 5. Security & compliance (Claude API surfaces + BAA scope)

Full detail in `SECURITY.md`. The critical rule for anyone wiring in Claude:

**In scope for our organization's BAA / usable with (de-identified where
required) case data — the programmatic API only:**

- **Claude Messages API** (`/v1/messages`) via the official SDK — the only path
  the agents use.
- **Prompt caching** and **structured outputs** (`output_config.format`) on the
  Messages API.
- Access routed through whichever surface matches the confirmed HIPAA posture:
  the direct Claude API under a signed BAA, or **AWS Bedrock / Google Vertex /
  Microsoft Foundry** (see `DEPLOY.md`).

**NEVER use with real patient data (out of scope):**

- The **Console / Workbench**, and any **free / Pro / Team** plan.
- **Cowork** and other consumer/product surfaces.
- Any surface not covered by the signed BAA.

**Redaction rule (defense in depth):** PHI/PII is redacted (`redactPhi` /
`redactRecord` / `auditSummary` from `@pv/shared`) before anything is logged
(`agent_task_log`) and before any **non-Claude** third party. In particular, only
the **de-identified** `deidentifiedSummary()` output is sent to the **Voyage AI**
embeddings API — never raw ICSR fields. Voyage requires its own BAA/de-ID review
(see `SECURITY.md`).
