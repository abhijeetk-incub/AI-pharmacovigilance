import Link from 'next/link';
import { apiGetSafe } from '../../../lib/api';
import { ChannelBadge, SeverityBadge, StatusBadge, shortId } from '../../../lib/ui';
import { ProcessCasePanel } from '../../../components/ProcessCasePanel';
import type { CaseDetail, SafetySignal } from '../../../lib/types';

export const dynamic = 'force-dynamic';

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase text-slate-400">{label}</dt>
      <dd className="text-sm text-slate-800">{value ?? '—'}</dd>
    </div>
  );
}

export default async function CaseDetailPage({ params }: { params: { id: string } }) {
  const detail = await apiGetSafe<CaseDetail | null>(`/api/cases/${params.id}`, null);
  if (!detail || !detail.case) {
    return (
      <div className="card p-6 text-slate-500">
        Case not found or API unavailable. <Link href="/cases" className="text-brand-700">Back to cases</Link>.
      </div>
    );
  }
  const { case: c, codes, duplicates, seriousness, report, audit } = detail;
  const signals = await apiGetSafe<SafetySignal[]>('/api/signals', []);
  const caseSignals = signals.filter((s) => s.related_case_ids.includes(c.id));
  const f = c.fields;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Link href="/cases" className="text-sm text-slate-500 hover:text-brand-700">
            ← Cases
          </Link>
          <h1 className="font-mono text-lg font-bold">{shortId(c.id)}</h1>
          <ChannelBadge channel={c.source_channel} />
          <StatusBadge status={c.status} />
          {seriousness && <SeverityBadge severity={seriousness.severity} />}
        </div>
      </div>

      <ProcessCasePanel caseId={c.id} />

      <div className="grid gap-4 md:grid-cols-2">
        {/* ICSR fields */}
        <div className="card">
          <div className="card-header">ICSR fields</div>
          <dl className="card-body grid grid-cols-2 gap-3">
            <Field label="Patient" value={f?.patient_initials} />
            <Field label="Age / Sex" value={`${f?.patient_age ?? '—'} / ${f?.patient_sex ?? '—'}`} />
            <Field label="Suspect drug" value={f?.suspect_drug} />
            <Field label="Dose" value={f?.drug_dose} />
            <Field label="Indication" value={f?.drug_indication} />
            <Field label="Onset date" value={f?.event_onset_date} />
            <Field label="Event" value={f?.event_description} />
            <Field label="Outcome" value={f?.event_outcome} />
            <Field label="Reporter" value={f?.reporter_name} />
            <Field label="Reporter type" value={f?.reporter_type} />
          </dl>
        </div>

        {/* Seriousness */}
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <span>Seriousness</span>
            {seriousness && <SeverityBadge severity={seriousness.severity} />}
          </div>
          <div className="card-body text-sm">
            {seriousness ? (
              <>
                <div className="mb-2 flex flex-wrap gap-1">
                  {Object.entries(seriousness.seriousness_criteria).map(([k, v]) => (
                    <span
                      key={k}
                      className={`badge ${v ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-500'}`}
                    >
                      {k.replace(/_/g, ' ')}: {v ? 'yes' : 'no'}
                    </span>
                  ))}
                </div>
                <p className="whitespace-pre-wrap text-slate-600">{seriousness.rationale}</p>
              </>
            ) : (
              <span className="text-slate-400">Not yet assessed.</span>
            )}
          </div>
        </div>

        {/* Medical codes */}
        <div className="card">
          <div className="card-header">Medical codes (MedDRA / WHO-DD)</div>
          <div className="card-body">
            {codes.length ? (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-400">
                  <tr>
                    <th className="py-1">Term</th>
                    <th>Code</th>
                    <th>WHO-DD</th>
                    <th>Conf.</th>
                  </tr>
                </thead>
                <tbody>
                  {codes.map((code, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="py-1">
                        {code.meddra_term ?? '—'}{' '}
                        {code.needs_review && (
                          <span className="badge bg-amber-100 text-amber-800">review</span>
                        )}
                      </td>
                      <td>{code.meddra_code ?? '—'}</td>
                      <td>{code.who_dd_code ?? '—'}</td>
                      <td>{code.confidence != null ? code.confidence.toFixed(2) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <span className="text-slate-400">No codes yet.</span>
            )}
          </div>
        </div>

        {/* Duplicates + signals */}
        <div className="card">
          <div className="card-header">Duplicates &amp; signals</div>
          <div className="card-body space-y-3 text-sm">
            <div>
              <div className="mb-1 text-xs uppercase text-slate-400">Duplicate matches</div>
              {duplicates.length ? (
                duplicates.map((d, i) => {
                  const other = d.case_id_a === c.id ? d.case_id_b : d.case_id_a;
                  return (
                    <div key={i} className="flex items-center gap-2">
                      <span className={`badge ${d.status === 'confirmed' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
                        {d.status}
                      </span>
                      <Link href={`/cases/${other}`} className="font-mono text-brand-700 hover:underline">
                        {shortId(other)}
                      </Link>
                      <span className="text-slate-400">sim {Number(d.similarity_score).toFixed(2)}</span>
                    </div>
                  );
                })
              ) : (
                <span className="text-slate-400">No duplicates detected.</span>
              )}
            </div>
            <div>
              <div className="mb-1 text-xs uppercase text-slate-400">Safety signals</div>
              {caseSignals.length ? (
                caseSignals.map((s) => (
                  <Link key={s.id} href="/signals" className="block text-brand-700 hover:underline">
                    ⚠ {s.drug} / {s.event}
                  </Link>
                ))
              ) : (
                <span className="text-slate-400">None flagged.</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Draft regulatory report */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <span>Draft regulatory report (E2B R3)</span>
          {report && (
            <div className="flex items-center gap-2">
              <span className={`badge ${report.validation?.valid ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                {report.validation?.valid ? 'valid' : 'invalid'}
              </span>
              <StatusBadge status={report.status} />
              <Link href={`/reports/${report.id}/review`} className="btn btn-primary">
                Review →
              </Link>
            </div>
          )}
        </div>
        <div className="card-body text-sm">
          {report ? (
            <>
              <p className="whitespace-pre-wrap text-slate-700">{report.draft_payload.narrative}</p>
              {report.citations?.length > 0 && (
                <div className="mt-3">
                  <div className="mb-1 text-xs uppercase text-slate-400">Citations</div>
                  <ul className="space-y-1">
                    {report.citations.map((cit, i) => (
                      <li key={i} className="text-xs">
                        <span className="rounded bg-yellow-100 px-1 text-slate-800">{cit.claim}</span>{' '}
                        <span className="font-mono text-slate-500">← {cit.source_field}</span>
                        {cit.quote && <span className="text-slate-400"> “{cit.quote}”</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <span className="text-slate-400">No report drafted yet.</span>
          )}
        </div>
      </div>

      {/* Audit trail */}
      <div className="card">
        <div className="card-header">Audit trail (agent_task_log)</div>
        <div className="card-body">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-400">
              <tr>
                <th className="py-1">Agent</th>
                <th>Model</th>
                <th>Status</th>
                <th>Latency</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.id} className="border-t border-slate-100 align-top">
                  <td className="py-1 font-medium">{a.agent_name}</td>
                  <td className="text-slate-500">{a.model_used ?? '—'}</td>
                  <td>
                    <span className={`badge ${a.status === 'ok' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                      {a.status}
                    </span>
                  </td>
                  <td className="text-slate-500">{a.latency_ms != null ? `${a.latency_ms}ms` : '—'}</td>
                  <td className="text-slate-600">{a.output_summary ?? a.error ?? '—'}</td>
                </tr>
              ))}
              {audit.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-400">
                    No agent activity yet — run the pipeline above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
