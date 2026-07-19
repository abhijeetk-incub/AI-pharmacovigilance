import Link from 'next/link';
import { apiGetSafe } from '../../../../lib/api';
import { StatusBadge } from '../../../../lib/ui';
import { ReviewForm } from '../../../../components/ReviewForm';
import type { RegulatoryReport } from '../../../../lib/types';

export const dynamic = 'force-dynamic';

export default async function ReviewPage({ params }: { params: { id: string } }) {
  const report = await apiGetSafe<RegulatoryReport | null>(`/api/reports/${params.id}`, null);
  if (!report) {
    return (
      <div className="card p-6 text-slate-500">
        Report not found or API unavailable.{' '}
        <Link href="/cases" className="text-brand-700">
          Back to cases
        </Link>
      </div>
    );
  }
  const missing = (report.validation?.missing ?? []) as Array<{ field: string; message: string }>;
  const invalid = (report.validation?.invalid ?? []) as Array<{ field: string; message: string }>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link href={`/cases/${report.case_id}`} className="text-sm text-slate-500 hover:text-brand-700">
          ← Case
        </Link>
        <h1 className="text-lg font-bold">Review regulatory report</h1>
        <StatusBadge status={report.status} />
        <span className={`badge ${report.validation?.valid ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
          {report.validation?.valid ? 'E2B valid' : 'E2B invalid'}
        </span>
      </div>

      <div className="rounded border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
        ⚠ Human sign-off required. This platform never auto-submits to a health authority.
      </div>

      {(missing.length > 0 || invalid.length > 0) && (
        <div className="card">
          <div className="card-header text-red-700">Validation issues</div>
          <div className="card-body text-sm">
            <ul className="list-inside list-disc text-slate-700">
              {missing.map((m, i) => (
                <li key={`m${i}`}>
                  <span className="font-mono">{m.field}</span>: {m.message} (missing)
                </li>
              ))}
              {invalid.map((m, i) => (
                <li key={`i${i}`}>
                  <span className="font-mono">{m.field}</span>: {m.message} (invalid)
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <div className="card-header">Structured E2B(R3) payload</div>
          <pre className="card-body overflow-auto text-xs text-slate-700">
            {JSON.stringify(report.draft_payload, null, 2)}
          </pre>
        </div>
        <div className="card">
          <div className="card-header">Human-in-the-loop review</div>
          <div className="card-body">
            <ReviewForm report={report} />
          </div>
        </div>
      </div>

      {report.citations?.length > 0 && (
        <div className="card">
          <div className="card-header">Citations</div>
          <ul className="card-body space-y-1 text-xs">
            {report.citations.map((c, i) => (
              <li key={i}>
                <span className="rounded bg-yellow-100 px-1">{c.claim}</span>{' '}
                <span className="font-mono text-slate-500">← {c.source_field}</span>
                {c.quote && <span className="text-slate-400"> “{c.quote}”</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
