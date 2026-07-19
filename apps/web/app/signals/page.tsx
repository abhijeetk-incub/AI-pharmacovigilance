import Link from 'next/link';
import { apiGetSafe } from '../../lib/api';
import { shortId } from '../../lib/ui';
import type { SafetySignal } from '../../lib/types';

export const dynamic = 'force-dynamic';

export default async function SignalsPage() {
  const signals = await apiGetSafe<SafetySignal[]>('/api/signals', []);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-800">Safety signals</h1>
      {signals.length === 0 && (
        <div className="card p-6 text-slate-400">No signals detected yet.</div>
      )}
      <div className="space-y-3">
        {signals.map((s) => (
          <div key={s.id} className="card">
            <div className="card-header flex items-center justify-between">
              <span>
                ⚠ {s.drug ?? 'unknown drug'} / {s.event ?? 'unknown event'}
              </span>
              {s.confidence != null && (
                <span className="badge bg-violet-100 text-violet-800">
                  confidence {s.confidence.toFixed(2)}
                </span>
              )}
            </div>
            <div className="card-body space-y-2 text-sm">
              <p className="text-slate-700">{s.description}</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs uppercase text-slate-400">Related cases:</span>
                {s.related_case_ids.map((id) => (
                  <Link
                    key={id}
                    href={`/cases/${id}`}
                    className="font-mono text-xs text-brand-700 hover:underline"
                  >
                    {shortId(id)}
                  </Link>
                ))}
              </div>
              <p className="text-xs text-slate-400">
                detected {new Date(s.detected_at).toLocaleString()}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
