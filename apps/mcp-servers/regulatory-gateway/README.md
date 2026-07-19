# regulatory-gateway MCP server (`@pv/mcp-regulatory-gateway`)

Prepares and validates E2B(R3) draft reports and holds them for human sign-off.

> ⚠️ **This server never calls a live regulatory authority API.** It only
> validates and stages drafts. Submission to a health authority is always a
> human action (see `/reports/[id]/review` + RBAC in the web app).

| Tool | Purpose |
| --- | --- |
| `validate_e2b_payload` | Check a draft against required E2B(R3) rules → `{ valid, missing[], invalid[] }`. Pure. |
| `submit_draft_for_review` | Validate + stage a draft as **pending_review**. Returns `submission_id`. Never auto-submits. |
| `get_submission_status` | Status + validity of a staged draft. |

The Regulatory Reporting Agent must get `valid: true` from `validate_e2b_payload`
before a draft is marked ready for review.

## Run standalone

```bash
pnpm --filter @pv/mcp-regulatory-gateway start
```
