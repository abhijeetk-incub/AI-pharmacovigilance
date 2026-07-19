# terminology MCP server (`@pv/mcp-terminology`)

MedDRA / WHO Drug Dictionary lookups.

| Tool | Purpose |
| --- | --- |
| `lookup_meddra_term` | Best-matching MedDRA PT + code for a free-text symptom + confidence. |
| `list_candidates` | Top-N candidate MedDRA matches — the Medical Coding Agent reasons over these instead of trusting one hard match. |
| `lookup_who_dd` | WHO-DD code for a drug name + confidence + alternatives. |

## Dev dictionary vs. production licensed data

For local dev these tools query the seeded `meddra_terms` and `who_dd_drugs`
tables (a small sample of common terms — see `infra/db/seed.sql`). Matching uses
a Dice-coefficient string similarity over the preferred term and its synonyms.

**Production swap-in:** MedDRA and WHO-DD are licensed datasets. Load the full
licensed dictionaries into the same two tables (same columns), or repoint these
handlers at your licensed terminology service. **No agent code changes are
required** — the tool contract is unchanged.

## Run standalone

```bash
pnpm --filter @pv/mcp-terminology start
```
