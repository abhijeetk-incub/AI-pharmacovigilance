import type { CaseStatus } from './types';

const STATUS_COLORS: Record<string, string> = {
  intake: 'bg-slate-100 text-slate-700',
  validating: 'bg-amber-100 text-amber-800',
  input_required: 'bg-orange-100 text-orange-800',
  coding: 'bg-sky-100 text-sky-800',
  duplicate_check: 'bg-sky-100 text-sky-800',
  seriousness: 'bg-violet-100 text-violet-800',
  signal_review: 'bg-violet-100 text-violet-800',
  reporting: 'bg-indigo-100 text-indigo-800',
  notified: 'bg-teal-100 text-teal-800',
  closed: 'bg-green-100 text-green-800',
  failed: 'bg-red-100 text-red-800',
};

export function StatusBadge({ status }: { status: CaseStatus | string }) {
  return (
    <span className={`badge ${STATUS_COLORS[status] ?? 'bg-slate-100 text-slate-700'}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

const SEVERITY_COLORS: Record<string, string> = {
  non_serious: 'bg-green-100 text-green-800',
  serious: 'bg-red-100 text-red-800',
  fatal: 'bg-black text-white',
};

export function SeverityBadge({ severity }: { severity: string | null | undefined }) {
  if (!severity) return <span className="badge bg-slate-100 text-slate-500">unassessed</span>;
  return (
    <span className={`badge ${SEVERITY_COLORS[severity] ?? 'bg-slate-100'}`}>
      {severity.replace(/_/g, ' ')}
    </span>
  );
}

const CHANNEL_ICON: Record<string, string> = {
  email: '✉️',
  portal: '🖥️',
  voice: '📞',
  pdf: '📄',
  chat: '💬',
};

export function ChannelBadge({ channel }: { channel: string }) {
  return (
    <span className="badge bg-slate-100 text-slate-600">
      {CHANNEL_ICON[channel] ?? '•'} {channel}
    </span>
  );
}

export function shortId(id: string): string {
  return id.slice(0, 8);
}
