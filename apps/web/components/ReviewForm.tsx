'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { API_BASE } from '../lib/api';
import { getCookie } from './RoleSwitcher';
import type { RegulatoryReport } from '../lib/types';

/** Human-in-the-loop review: approve / edit / reject a draft regulatory report. */
export function ReviewForm({ report }: { report: RegulatoryReport }) {
  const router = useRouter();
  const [narrative, setNarrative] = useState<string>(report.draft_payload.narrative ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const act = async (action: 'approve' | 'reject' | 'submit') => {
    if (action === 'reject' && !reason.trim()) {
      setMsg('A reason is required to reject.');
      return;
    }
    setBusy(true);
    setMsg(null);
    const role = getCookie('pv_role') ?? 'viewer';
    const notes =
      action === 'reject'
        ? reason
        : narrative !== report.draft_payload.narrative
          ? `Reviewer edited narrative. ${reason}`.trim()
          : reason;
    try {
      const res = await fetch(`${API_BASE}/api/reports/${report.id}/review`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-pv-role': role },
        body: JSON.stringify({ action, notes, reviewer: role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error ?? `Failed (${res.status})`);
      } else {
        setMsg(`Report ${data.status}.`);
        router.refresh();
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const terminal = ['approved', 'rejected', 'submitted'].includes(report.status);

  return (
    <div className="space-y-4">
      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">
          Narrative (editable)
        </label>
        <textarea
          className="h-40 w-full rounded-md border border-slate-300 p-2 text-sm"
          value={narrative}
          onChange={(e) => setNarrative(e.target.value)}
          disabled={terminal}
        />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-slate-700">
          Reviewer notes / rejection reason
        </label>
        <textarea
          className="h-20 w-full rounded-md border border-slate-300 p-2 text-sm"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={terminal}
          placeholder="Required to reject; optional otherwise"
        />
      </div>
      {msg && <div className="rounded bg-slate-100 px-3 py-2 text-sm text-slate-700">{msg}</div>}
      {!terminal && (
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={() => act('approve')} disabled={busy}>
            Approve
          </button>
          <button className="btn btn-danger" onClick={() => act('reject')} disabled={busy}>
            Reject
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => act('submit')}
            disabled={busy}
            title="Admin only: mark as submitted to the authority"
          >
            Mark submitted
          </button>
        </div>
      )}
      {terminal && (
        <p className="text-sm text-slate-500">
          This report is <strong>{report.status}</strong>
          {report.reviewed_by ? ` by ${report.reviewed_by}` : ''}. No further action.
        </p>
      )}
    </div>
  );
}
