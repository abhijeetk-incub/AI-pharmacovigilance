/**
 * Terminology MCP tools — MedDRA / WHO-DD lookups.
 *
 * DEV NOTE: backed by the seeded `meddra_terms` / `who_dd_drugs` tables (a small
 * sample). In production, swap these tables for the licensed MedDRA and WHO Drug
 * Dictionary datasets (load them into the same tables, or point these tools at
 * the licensed service). No agent code changes are needed — only the data source.
 */
import { defineTool, type ToolDef } from '@pv/mcp-kit';
import { getDb, schema } from '@pv/shared/db';
import { z } from 'zod';
import { bestScore, similarity } from './match.js';

const db = getDb();

async function rankMeddra(query: string, topN: number) {
  const rows = await db.select().from(schema.meddraTerms);
  return rows
    .map((r) => ({
      preferred_term: r.preferredTerm,
      meddra_code: r.meddraCode,
      soc: r.soc,
      confidence: Number(bestScore(query, r.preferredTerm, r.synonyms).toFixed(3)),
    }))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, topN);
}

const lookup_meddra_term = defineTool({
  name: 'lookup_meddra_term',
  description:
    'Return the single best-matching MedDRA preferred term + code for a free-text symptom, with a confidence score in [0,1].',
  inputSchema: z.object({ free_text_symptom: z.string().min(1) }),
  handler: async ({ free_text_symptom }) => {
    const [best] = await rankMeddra(free_text_symptom, 1);
    if (!best) return { match: null, confidence: 0 };
    return { match: best, confidence: best.confidence };
  },
});

const list_candidates = defineTool({
  name: 'list_candidates',
  description:
    'Return multiple candidate MedDRA matches for a free-text symptom so the Medical Coding Agent can reason over them (do NOT trust a single hard match).',
  inputSchema: z.object({
    free_text_symptom: z.string().min(1),
    top_n: z.number().int().min(1).max(20).default(5),
  }),
  handler: async ({ free_text_symptom, top_n }) => {
    return { candidates: await rankMeddra(free_text_symptom, top_n) };
  },
});

const lookup_who_dd = defineTool({
  name: 'lookup_who_dd',
  description: 'Return the WHO Drug Dictionary code for a drug name (best match + confidence).',
  inputSchema: z.object({ drug_name: z.string().min(1) }),
  handler: async ({ drug_name }) => {
    const rows = await db.select().from(schema.whoDdDrugs);
    const ranked = rows
      .map((r) => ({
        drug_name: r.drugName,
        who_dd_code: r.whoDdCode,
        atc_code: r.atcCode,
        confidence: Number(bestScore(drug_name, r.drugName, r.synonyms).toFixed(3)),
      }))
      .sort((a, b) => b.confidence - a.confidence);
    const best = ranked[0];
    if (!best || best.confidence < 0.3) return { match: null, confidence: best?.confidence ?? 0 };
    return { match: best, confidence: best.confidence, alternatives: ranked.slice(1, 4) };
  },
});

export const _internal = { similarity };

export const tools: Record<string, ToolDef> = {
  lookup_meddra_term,
  list_candidates,
  lookup_who_dd,
};
