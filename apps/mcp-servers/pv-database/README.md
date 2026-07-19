# pv-database MCP server (`@pv/mcp-pv-database`)

The only component that talks to PostgreSQL. Wraps the `@pv/shared` Drizzle
query layer. Every input is Zod-validated; every query is parameterized — no raw
SQL string interpolation.

## Tools

| Tool | Purpose |
| --- | --- |
| `create_case` | Insert a new case from a raw report → returns `case_id`. |
| `get_case` | Full case record + normalized ICSR fields. |
| `list_cases` | Filtered list (status / channel / search) for the dashboard. |
| `update_case_status` | Update status + append to `agent_task_log`. |
| `save_case_fields` | Upsert normalized ICSR fields (Intake Agent). |
| `save_case_embedding` | Upsert a 1024-dim case embedding (de-identified input only). |
| `search_similar_cases` | pgvector cosine search → top-k nearest cases. |
| `save_medical_codes` | Insert MedDRA/WHO-DD codes (Medical Coding Agent). |
| `get_medical_codes` | Codes for a case. |
| `save_duplicate_link` | Record a duplicate candidate (Duplicate Detection Agent). |
| `get_duplicate_links` | Duplicate links for a case. |
| `save_seriousness_assessment` | Record seriousness (Seriousness Agent). |
| `get_seriousness_assessment` | Latest seriousness for a case. |
| `query_cases_by_drug` | Historical cases by drug/event (Signal Detection Agent). |
| `save_safety_signal` | Record a detected signal. |
| `list_safety_signals` | All signals (for `/signals`). |
| `save_regulatory_report` | Upsert an E2B(R3) draft (Regulatory Reporting Agent). |
| `get_regulatory_report` | Report by id or latest for a case. |
| `update_report_status` | **Human-gated** approve/reject/submitted with reviewer + notes. |
| `log_agent_action` | Append to the audit trail. |
| `get_agent_task_log` | Full audit trail for a case. |

## Least-privilege notes

- No tool deletes cases or performs arbitrary SQL.
- `update_report_status` is the only path that advances a report toward
  submission and always records a human reviewer — the regulatory-gateway
  server never auto-submits (see `SECURITY.md`).

## Run standalone

```bash
# needs DATABASE_URL (see .env). Bring infra up first: pnpm db:up
pnpm --filter @pv/mcp-pv-database start

# inspector
npx @modelcontextprotocol/inspector tsx apps/mcp-servers/pv-database/src/main.ts
```
