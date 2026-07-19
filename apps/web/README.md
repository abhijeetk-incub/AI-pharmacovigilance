# Web dashboard (`@pv/web`)

Next.js 14 (App Router) + Tailwind case-review dashboard. Reads data through the
orchestrator's thin API (`NEXT_PUBLIC_API_BASE_URL`, default `http://localhost:7900`),
which in turn calls the pv-database MCP server.

## Pages

| Route | Purpose |
| --- | --- |
| `/cases` | List with status / severity / channel filters + drug/event search. |
| `/cases/[id]` | Full detail: ICSR fields, MedDRA/WHO-DD codes, duplicate matches, seriousness rationale, signal flags, draft E2B report with **highlighted citations**, full `agent_task_log` audit trail, and a live pipeline runner (SSE). |
| `/signals` | Detected safety signals with related-case links. |
| `/reports/[id]/review` | Human-in-the-loop approve / edit / reject (with reason). RBAC-gated. |

## Real-time

The case page's **Run pipeline** button opens an SSE stream to
`/api/cases/:id/process/stream` and shows each status/agent event live, then
refreshes the page.

## RBAC (dev)

A role switcher (top-right) sets a `pv_role` cookie. `middleware.ts` restricts the
review screen to `pv_reviewer` / `pv_admin`, and the orchestrator API enforces the
same permissions on the write endpoints. In production, replace the cookie with a
verified identity (JWT/OIDC) — see `SECURITY.md`.

## Run

```bash
pnpm --filter @pv/orchestrator start   # API on :7900 (or `pnpm dev` for both)
pnpm --filter @pv/web dev              # dashboard on :3000
```
