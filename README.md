# Pharmacovigilance Multi-Agent Platform

AI-assisted adverse-event (AE) case management: a Claude Agent SDK orchestrator
coordinates eight sub-agents through the pharmacovigilance lifecycle, backed by
six MCP tool servers, PostgreSQL + pgvector, RabbitMQ, and a Next.js review
dashboard. Regulatory submission is always human-gated.

> ⚠️ Reference architecture. Not a validated GxP system. Do **not** use with
> real patient data until the work in [`SECURITY.md`](./SECURITY.md) is done.

## Layout

```
apps/
  web/                 Next.js 14 + Tailwind — case review dashboard
  orchestrator/        Claude Agent SDK orchestrator + 8 sub-agents + A2A + queue workers
  mcp-servers/
    _template/         Reference MCP server (copy this to add one)
    pv-database/       DB access (cases, codes, seriousness, reports, audit, vector search)
    email-ingestion/   Fetch AE emails, follow-ups, notifications (mock provider for dev)
    terminology/       MedDRA / WHO-DD lookups (seeded sample dictionary)
    document-storage/  PDF / image / audio-transcript storage (local disk or S3)
    regulatory-gateway/ E2B(R3) validation + human-gated draft submission
    notifications/     Slack / Teams / SMS / email with templating
packages/
  shared/              AE case schema, agent task schema, models, PHI redaction, seed data
infra/
  docker-compose.yml   Postgres (pgvector) + RabbitMQ + Qdrant
  db/                  schema.sql, seed.sql, migrations
```

See [`CLAUDE.md`](./CLAUDE.md) for architecture and conventions.

## Quick start

```bash
# 0. Prereqs: Node >= 20.11, pnpm 9 (corepack enable), Docker.
corepack enable
cp .env.example .env          # fill in ANTHROPIC_API_KEY, VOYAGE_API_KEY

# 1. Install
pnpm install

# 2. Infra (Postgres + RabbitMQ + Qdrant)
pnpm db:up                    # schema.sql + seed.sql load on first init
pnpm db:migrate               # (idempotent; also runnable against an existing DB)
pnpm db:seed                  # 10 sample AE cases

# 3. Dev — web dashboard + orchestrator health check
pnpm dev                      # web on :3000, orchestrator health on :7900/health

# 4. Run one case end-to-end (synchronous path)
pnpm --filter @pv/orchestrator process-case -- <case_id>

# 5. Full e2e suite over the 10 seed cases
pnpm test:e2e
```

## Status

Built phase by phase (see `CLAUDE.md` §2). Each app/package has its own README
with details. Regulatory submission is human-gated by design.
