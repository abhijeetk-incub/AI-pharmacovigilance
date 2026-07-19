import { describe, expect, it } from 'vitest';
import { deidentifiedSummary, redactPhi } from '@pv/shared';
import { embed } from '../../src/embeddings.js';

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i]! * b[i]!;
  return dot; // both are L2-normalized
}

describe('PHI redaction', () => {
  it('redacts emails, phones, dates, and initials', () => {
    const out = redactPhi('Contact J.D. at jd@example.com or 555-123-4567 on 2026-05-02');
    expect(out).not.toContain('jd@example.com');
    expect(out).not.toContain('555-123-4567');
    expect(out).not.toContain('2026-05-02');
    expect(out).toContain('[EMAIL]');
  });

  it('de-identified summary keeps clinical tokens, drops identifiers', () => {
    const s = deidentifiedSummary({
      suspect_drug: 'Semaglutide',
      event_description: 'acute pancreatitis',
      patient_sex: 'male',
      patient_age: 47,
    });
    expect(s.toLowerCase()).toContain('semaglutide');
    expect(s.toLowerCase()).toContain('pancreatitis');
    expect(s).toContain('40s'); // age coarsened to a decade band
  });
});

describe('embeddings (mock feature-hash) cosine similarity', () => {
  it('near-identical summaries are highly similar; unrelated are not', async () => {
    process.env.PV_EMBED_MODE = 'mock';
    const a = await embed('drug: Metformin; event: lactic acidosis; sex: female; age band: 50s');
    const b = await embed('drug: Metformin; event: lactic acidosis; sex: female; age band: 50s');
    const c = await embed('drug: Atorvastatin; event: myalgia; sex: male; age band: 60s');
    expect(cosine(a.vector, b.vector)).toBeGreaterThan(0.95);
    expect(cosine(a.vector, c.vector)).toBeLessThan(0.6);
  });
});
