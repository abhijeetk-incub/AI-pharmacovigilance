import Link from 'next/link';
import { apiGetSafe } from '../../lib/api';
import { ChannelBadge, SeverityBadge, StatusBadge, shortId } from '../../lib/ui';
import type { AeCase } from '../../lib/types';

export const dynamic = 'force-dynamic';

const STATUSES = [
  'intake',
  'validating',
  'input_required',
  'coding',
  'duplicate_check',
  'seriousness',
  'signal_review',
  'reporting',
  'notified',
  'closed',
  'failed',
];
const CHANNELS = ['email', 'portal', 'voice', 'pdf', 'chat'];

export default async function CasesPage({
  searchParams,
}: {
  searchParams: { status?: string; channel?: string; search?: string };
}) {
  const qs = new URLSearchParams();
  if (searchParams.status) qs.set('status', searchParams.status);
  if (searchParams.channel) qs.set('channel', searchParams.channel);
  if (searchParams.search) qs.set('search', searchParams.search);
  const cases = await apiGetSafe<AeCase[]>(`/api/cases?${qs.toString()}`, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">Cases</h1>
        <span className="text-sm text-slate-500">{cases.length} case(s)</span>
      </div>

      {/* Filters */}
      <form className="card flex flex-wrap items-end gap-3 p-3" method="get">
        <div>
          <label className="mb-1 block text-xs text-slate-500">Search (drug / event)</label>
          <input
            name="search"
            defaultValue={searchParams.search}
            className="rounded border border-slate-300 px-2 py-1 text-sm"
            placeholder="e.g. semaglutide"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-500">Status</label>
          <select name="status" defaultValue={searchParams.status ?? ''} className="rounded border border-slate-300 px-2 py-1 text-sm">
            <option value="">any</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-500">Channel</label>
          <select name="channel" defaultValue={searchParams.channel ?? ''} className="rounded border border-slate-300 px-2 py-1 text-sm">
            <option value="">any</option>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <button className="btn btn-secondary" type="submit">
          Filter
        </button>
        <Link href="/cases" className="btn btn-secondary">
          Reset
        </Link>
      </form>

      {/* Table */}
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Case</th>
              <th className="px-4 py-2">Channel</th>
              <th className="px-4 py-2">Drug</th>
              <th className="px-4 py-2">Event</th>
              <th className="px-4 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cases.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-4 py-2 font-mono">
                  <Link href={`/cases/${c.id}`} className="text-brand-700 hover:underline">
                    {shortId(c.id)}
                  </Link>
                </td>
                <td className="px-4 py-2">
                  <ChannelBadge channel={c.source_channel} />
                </td>
                <td className="px-4 py-2">{c.fields?.suspect_drug ?? '—'}</td>
                <td className="px-4 py-2">{c.fields?.event_description ?? '—'}</td>
                <td className="px-4 py-2">
                  <StatusBadge status={c.status} />
                </td>
              </tr>
            ))}
            {cases.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  No cases. Is the orchestrator API running on :7900? Try <code>pnpm db:seed</code>.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
