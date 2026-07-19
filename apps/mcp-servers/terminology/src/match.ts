/** Lightweight string similarity (Dice coefficient over character bigrams). */
export function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const t = normalize(s).replace(/\s/g, '');
  for (let i = 0; i < t.length - 1; i++) {
    const bg = t.slice(i, i + 2);
    m.set(bg, (m.get(bg) ?? 0) + 1);
  }
  return m;
}

/** Dice coefficient in [0,1]. */
export function similarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return 1;
  if (na.length < 2 || nb.length < 2) return na === nb ? 1 : 0;
  const A = bigrams(a);
  const B = bigrams(b);
  let overlap = 0;
  let sizeA = 0;
  let sizeB = 0;
  for (const v of A.values()) sizeA += v;
  for (const v of B.values()) sizeB += v;
  for (const [bg, count] of A) {
    const bc = B.get(bg);
    if (bc) overlap += Math.min(count, bc);
  }
  return (2 * overlap) / (sizeA + sizeB);
}

/** Best score of a query against a term plus its synonyms. */
export function bestScore(query: string, term: string, synonyms: string[]): number {
  return Math.max(similarity(query, term), ...synonyms.map((s) => similarity(query, s)), 0);
}
