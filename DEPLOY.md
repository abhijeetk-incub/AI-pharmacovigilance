# DEPLOY.md — Deployment guide

Reference architecture. Complete every item in `SECURITY.md` §3 before any
deployment that touches real patient data.

## Images

| Image | Dockerfile | Notes |
| --- | --- | --- |
| orchestrator | `apps/orchestrator/Dockerfile` | HTTP API + A2A; includes all MCP servers (in-process). Same image runs the queue worker (`command: worker`). |
| web | `apps/web/Dockerfile` | Next.js dashboard. `NEXT_PUBLIC_API_BASE_URL` is a **build arg** (baked into the client bundle). |
| MCP (any) | `infra/docker/Dockerfile.mcp` | Parameterized by `--build-arg MCP_SERVER=<name>` to run one MCP server standalone. Only needed to expose a server over MCP to external clients. |

All builds use the **repo root** as context.

## One-command local prod

```bash
cp .env.example .env      # fill in the secrets below
docker compose -f infra/docker-compose.prod.yml --env-file .env up -d --build
# web → http://localhost:3000 , orchestrator → http://localhost:7900/health
```

Postgres loads `infra/db/schema.sql` + `seed.sql` on first init. Against an
existing DB, run `pnpm db:migrate && pnpm db:seed`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | for live LLM | Claude Messages API key. Omit → agents run in deterministic mock mode. |
| `VOYAGE_API_KEY` | for live embeddings | Voyage AI embeddings (de-identified input only). Omit → mock embeddings. |
| `DATABASE_URL` | yes | Postgres (pgvector) connection string. Use `sslmode=require` in prod. |
| `RABBITMQ_URL` | for async pipeline | Message broker URL. |
| `QDRANT_URL` | optional | Qdrant (pgvector is the default vector store). |
| `NEXT_PUBLIC_API_BASE_URL` | yes (web build) | Orchestrator base URL the browser calls. |
| `POSTGRES_PASSWORD` | yes | Postgres password (compose refuses to start without it). |
| `AUTH_JWT_SECRET` | prod | Replace dev cookie/header auth with a real IdP. |

Never commit real credentials — use only `.env.example` placeholders in git;
inject real values via your platform's secret manager.

## Claude API access path (choose per your HIPAA posture)

Route Claude access through whichever matches your organization's **confirmed**
compliance posture (see `SECURITY.md` §2):

- **Direct Claude API under a signed BAA** — set `ANTHROPIC_API_KEY`.
- **AWS Bedrock / Google Vertex AI / Microsoft Foundry** — use the platform
  client + credentials for that provider (covered by your cloud BAA). Swap the
  client construction in `apps/orchestrator/src/llm.ts` accordingly.

Only the programmatic Messages API is in scope — never the Console/Workbench,
free/Pro/Team plans, or consumer surfaces for real patient data.

## CI (`.github/workflows/ci.yml`)

- **lint-typecheck** — `pnpm typecheck` + `pnpm lint`.
- **e2e** — spins up pgvector, runs unit tests + the Phase 8 e2e suite in mock
  mode, uploads `tests/e2e/report.md`.
- **build-images** — builds the orchestrator, web, and an MCP server image.

## Production checklist (excerpt — full list in SECURITY.md §3)

- [ ] Commit `pnpm-lock.yaml` and switch installs to `--frozen-lockfile`.
- [ ] Encrypted volumes + TLS (`infra/ENCRYPTION.md`); secrets in a KMS/vault.
- [ ] Real IdP (OIDC/JWT) replacing the dev role cookie; lock down CORS.
- [ ] Signed BAA (Anthropic or cloud provider); Voyage de-ID/BAA confirmed.
- [ ] Licensed MedDRA / WHO-DD loaded into the terminology tables.
- [ ] Health checks, autoscaling, log aggregation, dependency/image scanning.
```
