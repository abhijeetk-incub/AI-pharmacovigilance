'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { API_BASE } from '../lib/api';

interface Ev {
  type: string;
  agent?: string;
  status?: string;
  state?: string;
  summary?: string;
  latencyMs?: number;
  error?: string;
}

/** Runs the pipeline for a case and streams live status via SSE. */
export function ProcessCasePanel({ caseId }: { caseId: string }) {
  const [events, setEvents] = useState<Ev[]>([]);
  const [running, setRunning] = useState(false);
  const esRef = useRef<EventSource | null>(null);
  const router = useRouter();

  const start = () => {
    setEvents([]);
    setRunning(true);
    const es = new EventSource(`${API_BASE}/api/cases/${caseId}/process/stream`);
    esRef.current = es;
    es.onmessage = (m) => {
      try {
        const e = JSON.parse(m.data) as Ev;
        setEvents((prev) => [...prev, e]);
        if (e.type === 'done' || e.type === 'error') {
          es.close();
          setRunning(false);
          router.refresh();
        }
      } catch {
        /* ignore keep-alives */
      }
    };
    es.addEventListener('end', () => {
      es.close();
      setRunning(false);
      router.refresh();
    });
    es.onerror = () => {
      es.close();
      setRunning(false);
      router.refresh();
    };
  };

  return (
    <div className="card">
      <div className="card-header flex items-center justify-between">
        <span>Pipeline</span>
        <button className="btn btn-primary" onClick={start} disabled={running}>
          {running ? 'Running…' : '▶ Run pipeline'}
        </button>
      </div>
      {events.length > 0 && (
        <div className="card-body space-y-1 text-xs font-mono">
          {events.map((e, i) => (
            <div key={i} className={e.type === 'error' ? 'text-red-600' : 'text-slate-600'}>
              {e.type === 'status' && <>→ status: {e.status}</>}
              {e.type === 'agent' && (
                <>
                  ✓ {e.agent} [{e.state}] {e.latencyMs}ms — {e.summary}
                </>
              )}
              {e.type === 'done' && <span className="text-green-600">✓ done: {e.status}</span>}
              {e.type === 'error' && <>✗ {e.error}</>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
