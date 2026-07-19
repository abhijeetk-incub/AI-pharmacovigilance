# Orchestrator tests

## Unit (`pnpm --filter @pv/orchestrator test`)

Vitest over pure functions (PHI redaction, de-identified summaries, mock
embedding similarity). No DB or API keys required.

## End-to-end (`pnpm test:e2e`)

`tests/e2e/run.ts` seeds a fresh DB with the 10 sample cases, runs
`processCase()` for each in deterministic mock mode, and asserts:

- every case reaches a terminal status (all seed cases → `closed`);
- every pipeline step is present in `agent_task_log`;
- seriousness labels match expectations;
- the duplicate pair (c2 ↔ c6) and the Semaglutide/acute-pancreatitis signal
  are detected;
- every E2B(R3) draft passes `validate_e2b_payload`.

It writes a markdown pass/fail summary to `tests/e2e/report.md` and exits
non-zero on any failure.

**Requires** Postgres (with pgvector) running — `pnpm db:up`. It resets the
`public` schema, so point `DATABASE_URL` at a disposable/test database.

## Replay one case

```bash
pnpm --filter @pv/orchestrator replay-case -- <case_id>
```
