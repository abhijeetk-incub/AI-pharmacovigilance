/**
 * Embeddings helper for duplicate detection.
 *
 * IMPORTANT: only DE-IDENTIFIED text should be passed here (callers use
 * deidentifiedSummary() from @pv/shared). In live mode text is sent to Voyage
 * AI; in mock mode a deterministic feature-hash embedding is produced locally
 * so cosine similarity still reflects content overlap (no network, no keys).
 */
import { env } from '@pv/shared';

const DIM = 1024;

function isMock(): boolean {
  if (process.env.PV_EMBED_MODE === 'mock') return true;
  if (process.env.PV_EMBED_MODE === 'live') return false;
  return !env.VOYAGE_API_KEY;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
}

function fnv1a(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic feature-hash embedding: cosine ≈ token overlap. */
function featureHashEmbed(text: string): number[] {
  const v = new Array<number>(DIM).fill(0);
  const toks = tokenize(text);
  // unigrams + adjacent bigrams for a little more signal
  const grams = [...toks, ...toks.slice(1).map((t, i) => `${toks[i]}_${t}`)];
  for (const g of grams) {
    const idx = fnv1a(g) % DIM;
    const sign = fnv1a(g, 1099511628211 >>> 0) % 2 === 0 ? 1 : -1;
    v[idx]! += sign;
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

async function voyageEmbed(text: string): Promise<number[]> {
  const res = await fetch('https://api.voyageai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${env.VOYAGE_API_KEY}`,
    },
    body: JSON.stringify({ input: [text], model: env.VOYAGE_EMBED_MODEL, output_dimension: DIM }),
  });
  if (!res.ok) throw new Error(`Voyage API error ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as { data: Array<{ embedding: number[] }> };
  const vec = json.data[0]?.embedding;
  if (!vec || vec.length !== DIM) throw new Error(`unexpected Voyage embedding length: ${vec?.length}`);
  return vec;
}

export interface Embedding {
  vector: number[];
  model: string;
}

export async function embed(text: string): Promise<Embedding> {
  if (isMock()) {
    return { vector: featureHashEmbed(text), model: 'mock-feature-hash-1024' };
  }
  return { vector: await voyageEmbed(text), model: env.VOYAGE_EMBED_MODEL };
}
